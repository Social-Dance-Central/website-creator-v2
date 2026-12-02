// @ts-check
// The exported site's server.js, core: the Express app, security headers, the
// canonical-host redirect, /api/health, static files with their cache policy, the
// prerendered-route / 404 fallback and listen(). There is deliberately NO global body
// parser: a route that reads a body mounts its own small parser after its limiter
// (forms.mjs), so a request to any other path is never buffered or JSON-parsed.
//
// server.js is ONE standalone ESM program that runs under plain Node in the exported
// project (express 4 + web-push from server/worker/export-package). It is authored as
// the modules in this directory, one per subsystem, and assembled by
// assembleServerTemplate() (server/worker/templates/scaffold.ts) in
// SERVER_TEMPLATE_PARTS order:
//   core#setup, forms, tickets, core#health, live-scores, app-backend-health, push#push-send,
//   reminders, push#push-dispatch, wristband-profile, scheduled-blog, core#static
// so all parts share ONE top-level scope at runtime. The modules are never run as
// modules: their imports and exports exist so tsc (tsconfig.server-template.json, part
// of `npm run typecheck`) can check each one against the others.
//
// Assembly contract:
//  - A module's header (everything above its first `// ---SERVER_PART:<name>---` line,
//    like this comment) never ships: sibling imports, `@import` types, docs.
//  - A part runs from its marker line to the next marker (or the end of the file) and
//    ships verbatim, except that `export ` at the start of a line and TYPE-ONLY lines
//    are dropped: a line holding nothing but a one-line JSDoc tag comment
//    (`/** @type {…} */`, `/** @param {…} x @returns {…} */`) or a
//    `// @ts-expect-error <why>` directive. Put types on their own line so they never
//    ship; multi-line typedefs belong in types.d.ts.
//  - A new top-level name used by another module is `export`ed where it is declared and
//    imported in that module's header. Imports of npm/node modules live ONCE, in the
//    setup part below (re-exported from this header for the modules that use them).
//  - generateServerJs() then fills in the twelve `/*SCAFFOLD:<NAME>*/ <default>`
//    markers with JSON.stringify()'d, site-specific values (the defaults "", [] and {}
//    are what tsc sees; types.d.ts types the baked shapes as optional).
//
// server-js-snapshot.test.ts pins the assembled program byte for byte: a change to what
// exported sites run updates that snapshot (`npx vitest run <that file> -u`; review the
// diff). Behaviour is covered by express-server.runtime.test.ts (boots the real
// server.js) plus the block tests that evaluate one part (app-backend-health, app-push,
// wristband-profile). Marker blocks (`// ---APP_PUSH_START---` etc.) inside parts are
// what those tests cut out of the assembled program.
/** @import { Request } from "express" */
/** @import { RateWindow, WindowLimiterOptions } from "./types.js" */
import { distPath } from "./wristband-profile.mjs";

// Imported once in the setup part (one import block in server.js); used by other parts.
export { crc32, createECDH, createHmac, deflateSync, existsSync, express, isIP, path, randomBytes, randomUUID, readFileSync, timingSafeEqual };

// ---SERVER_PART:setup---
import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { createECDH, createHmac, randomBytes, randomUUID, timingSafeEqual } from "crypto";
import { existsSync, readFileSync } from "fs";
import { isIP } from "net";
import { crc32, deflateSync } from "zlib";

export const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const app = express();
// No "trust proxy": req.ip would be a guess about how many hops sit in front of us.
// Per-IP limits use clientIp() below instead.
const PORT = process.env.PORT || 3000;

// ---WINDOW_LIMITER_START---
// The client address behind every per-IP limit (forms, "Check setup", organizer push,
// wristband profiles). A copy of the editor host's rule in server/shared/client-ip.ts
// (which first prefers Cloudflare's CF-Connecting-IP behind its origin secret, a header
// this site never trusts); client-ip.parity.test.ts runs both over the same requests. On
// Railway the edge OVERWRITES X-Real-IP with the address it received the
// connection from, whereas X-Forwarded-For is a chain whose length varies with the CDN and
// internal hops in front, so "trust proxy 1" put a proxy address in req.ip as soon as one
// extra hop appeared and every visitor then shared one bucket. Only the X-Real-IP header
// is trusted, and only when Railway's environment marker says we run there; anywhere else
// the direct peer is used (fail closed, never a client-supplied header). With a CDN in
// front of the Railway service the edge address is what Railway sees, so visitors are then
// bucketed per CDN edge address, not collapsed into one.
/** @param {Request} req @returns {string} */
export function clientIp(req) {
  if (process.env["RAILWAY_ENVIRONMENT_ID"]) {
    const real = String(req.headers["x-real-ip"] || "").trim();
    if (real && isIP(real)) return real;
  }
  return req.socket.remoteAddress || "unknown";
}

// The bucket key of an address: IPv4 as is, IPv6 as its /64 (the smallest network a
// subscriber or a VPS is handed, so one visitor cannot mint a fresh bucket per address),
// IPv4-mapped IPv6 as the IPv4 address it carries. A copy of the editor's
// server/shared/limiter-key.ts (this program cannot import it); limiter-key.parity.test.ts
// runs both over the same addresses, so change them together.
/** @param {string} ip @returns {string} */
function limiterKey(ip) {
  const address = String(ip || "unknown").split("%")[0].toLowerCase();
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(address);
  if (mapped) return mapped[1];
  if (address.indexOf(":") === -1) return address;
  // An embedded IPv4 tail is always inside the low 64 bits, which the key drops.
  const halves = address.replace(/\d+\.\d+\.\d+\.\d+$/, "0:0").split("::");
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length > 1 && halves[1] ? halves[1].split(":") : [];
  const groups = halves.length > 1 ? head.concat(new Array(Math.max(0, 8 - head.length - tail.length)).fill("0"), tail) : head;
  return groups.slice(0, 4).map(function (group) { return (parseInt(group, 16) || 0).toString(16); }).join(":");
}

// ONE fixed-window per-IP limiter for the whole program: makeWindowLimiter({ windowMs, max,
// maxKeys }) returns limited(ip), which counts the hit and says whether the address is over
// its budget. State is bounded without ever refusing a visitor for being new: entries are
// kept in insertion order, which is also expiry order (an address whose window ended is
// swept and starts a new one at the back), so expired ones are swept off the front on every
// call and, when maxKeys live entries are tracked, the OLDEST one is evicted to make room.
// Flooding the table with fake addresses can only make old counters start over, it cannot
// lock out new visitors. Same policy as the collab server's createFixedWindowRateLimiter;
// window-limiter.parity.test.ts runs both over the same sequence.
/** @param {WindowLimiterOptions} options */
export function makeWindowLimiter(options) {
  /** @type {Map<string, RateWindow>} */
  const hits = new Map();
  /** @param {string | undefined} ip @returns {boolean} */
  return function limited(ip) {
    const key = limiterKey(ip || "unknown");
    const now = Date.now();
    for (const [oldKey, oldEntry] of hits) {
      if (oldEntry.resetAt > now) break;
      hits.delete(oldKey);
    }
    const entry = hits.get(key);
    if (entry) {
      if (entry.count >= options.max) return true;
      entry.count += 1;
      return false;
    }
    if (hits.size >= options.maxKeys) {
      const oldest = hits.keys().next();
      if (!oldest.done) hits.delete(oldest.value);
    }
    hits.set(key, { count: 1, resetAt: now + options.windowMs });
    return false;
  };
}
// ---WINDOW_LIMITER_END---

// ---READ_CAPPED_START---
// ONE body reader for every upstream answer this program reads (the festival project's
// REST API, the media CDN): the body is read as a stream and given up as soon as it passes
// maxBytes (the stream is cancelled, so a wrong or hostile upstream never fills this
// server's memory). readCapped answers the text ("" for no body) or null when too big;
// readCappedJson answers the parsed JSON, or null when the body is empty, too big or not
// JSON. The block tests (app-push, app-backend-health, wristband-profile) cut this block
// out together with their own.
/** @param {globalThis.Response} res @param {number} maxBytes @returns {Promise<string | null>} */
export async function readCapped(res, maxBytes) {
  if (!res.body) return "";
  const reader = res.body.getReader();
  /** @type {Uint8Array[]} */
  const chunks = [];
  let size = 0;
  for (;;) {
    const step = await reader.read();
    if (step.done) break;
    size += step.value.byteLength;
    if (size > maxBytes) {
      reader.cancel().catch(function () {});
      return null;
    }
    chunks.push(step.value);
  }
  return Buffer.concat(chunks).toString("utf8");
}
/** @param {globalThis.Response} res @param {number} maxBytes @returns {Promise<unknown>} */
export async function readCappedJson(res, maxBytes) {
  const text = await readCapped(res, maxBytes);
  if (!text) return null;
  try { return JSON.parse(text); } catch { return null; }
}
// ---READ_CAPPED_END---

// Security headers, set on EVERY response (static assets, API, canonical redirects,
// 404s) since this runs first and just decorates res before calling next(). helmet is
// deliberately kept out of exported sites (it's an editor-only dependency), so these are
// set by hand: the HSTS / nosniff / frame / referrer protections the editor/API server gets
// from helmet, and no X-Powered-By, minus CSP and the cross-origin isolation headers
// (COOP/CORP/X-Permitted-Cross-Domain-Policies), which embedded third-party widgets break.
// CSP is intentionally omitted: site owners paste arbitrary third-party embeds
// (TicketTailor, Billetweb, maps, analytics, custom HTML/Script blocks) that can already
// run JS, so a host allow-list only broke legitimate widgets (matches server/web).
app.disable("x-powered-by");
app.use(function (req, res, next) {
  // Force HTTPS for a year; Railway terminates TLS at the edge and serves HTTPS.
  res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  // Stop browsers MIME-sniffing a response away from its declared Content-Type.
  res.setHeader("X-Content-Type-Options", "nosniff");
  // Clickjacking guard: only same-origin pages may frame this site, and nothing frames the
  // organizer screen (/manage): an author script on a page of this site could otherwise load
  // it in a frame and watch an organizer sign in.
  res.setHeader("X-Frame-Options", /^\/manage\/?$/i.test(req.path) ? "DENY" : "SAMEORIGIN");
  // Don't leak full URLs (path + query) as the Referer to other origins.
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});

// Staff app address. The organizer screen (/manage) installs as its own app, but Android
// Chrome treats any page inside an installed app's scope as that app, and the attendee
// app's scope "/" covers /manage, so on one host the staff app shows as "already
// installed". With a second host (Admin -> App backend -> Staff app address, baked here;
// overridable with the STAFF_HOST env var) that host serves only the organizer screen:
// "/" and any other page go to /manage (files, /api/* and /manage itself pass), and
// /manage on every other host goes there. It also keeps author pages, and their
// scripts, off the origin organizers sign in on. Empty = /manage stays on every host.
const STAFF_HOST = (process.env.STAFF_HOST || /*SCAFFOLD:STAFF_HOST*/ "").toLowerCase();
app.use(function (req, res, next) {
  if (!STAFF_HOST || (req.method !== "GET" && req.method !== "HEAD")) return next();
  const onStaffHost = String(req.headers.host || "").toLowerCase() === STAFF_HOST;
  const isManage = /^\/manage\/?$/i.test(req.path);
  const query = req.originalUrl.indexOf("?") === -1 ? "" : req.originalUrl.slice(req.originalUrl.indexOf("?"));
  if (!onStaffHost) {
    if (isManage) return res.redirect(302, "https://" + STAFF_HOST + "/manage" + query);
    return next();
  }
  // A page is a path without a file extension; files (the build, icons, sw.js, the
  // manifests) are served as usual.
  const isPage = req.path.indexOf("/api/") !== 0 && !/\.[a-z0-9]+$/i.test(req.path);
  if (isPage && !isManage) return res.redirect(302, "/manage" + query);
  next();
});

// Canonical-host 301 redirect. When a canonical host is configured, any request that
// arrives on a DIFFERENT host is permanently redirected to it, so search engines and
// AI crawlers index a single URL (e.g. apex -> www, or .com -> .es) instead of treating
// both hosts as duplicate content. The default is baked from the site's Canonical URL
// (editor SEO panel) at export time; override at runtime with the CANONICAL_HOST env var.
// Empty disables the redirect. CANONICAL_HOST_EXCLUDE lists paths that must NOT be
// redirected — e.g. an ads landing that has to keep serving on its campaign domain so a
// cross-domain hop doesn't get the ad rejected. It is baked from the site's noindexed
// pages and overridable via the CANONICAL_HOST_EXCLUDE env var (comma-separated); paths
// are matched case-insensitively with any trailing slash ignored. Deliberately skipped:
// non-GET/HEAD requests (form POSTs to /api are never rewritten), /api/* (the health
// check must return 200), Railway's own *.railway.app hosts (internal health checks +
// the default deploy domain) and the staff app address (above).
const CANONICAL_HOST = process.env.CANONICAL_HOST || /*SCAFFOLD:CANONICAL_HOST*/ "";
const CANONICAL_HOST_EXCLUDE = new Set(
  (process.env.CANONICAL_HOST_EXCLUDE
    ? process.env.CANONICAL_HOST_EXCLUDE.split(",")
    : /*SCAFFOLD:CANONICAL_HOST_EXCLUDE*/ [])
    .map(function (p) { return p.trim().toLowerCase().replace(/\/+$/, ""); })
    .filter(Boolean)
);
app.use(function (req, res, next) {
  const host = req.headers.host;
  const normPath = req.path.toLowerCase().replace(/\/+$/, "");
  if (
    CANONICAL_HOST &&
    host &&
    host !== CANONICAL_HOST &&
    host.toLowerCase() !== STAFF_HOST &&
    (req.method === "GET" || req.method === "HEAD") &&
    host.indexOf(".railway.app") === -1 &&
    req.path.indexOf("/api/") !== 0 &&
    !CANONICAL_HOST_EXCLUDE.has(normPath)
  ) {
    return res.redirect(301, "https://" + CANONICAL_HOST + req.originalUrl);
  }
  next();
});

// ---SERVER_PART:health---
app.get("/api/health", (req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

// ---SERVER_PART:static---
// The organizer screen's link preview (QR code wristbands plugin). Without a canonical URL
// its prerendered head names the staff icon by a site-relative og:image (route-head.ts),
// and link previews (WhatsApp, iMessage, Slack) run no script to complete it, so /manage
// is answered here with this request's https origin in front of that path. Only a plain
// host is used (the canonical host first); the page itself is read once.
const MANAGE_HTML_FILE = path.join(distPath, "manage", "index.html");
const SHARE_IMAGE_RE = /(<meta (?:property="og:image"|name="twitter:image") content=")\/(?!\/)/g;
const PLAIN_HOST_RE = /^[a-z0-9.-]+(?::\d{1,5})?$/i;
/** @type {string | null | undefined} */
let manageHtml;
app.get(/^\/manage\/?$/i, function (req, res, next) {
  if (manageHtml === undefined) manageHtml = existsSync(MANAGE_HTML_FILE) ? readFileSync(MANAGE_HTML_FILE, "utf8") : null;
  if (manageHtml === null) return next();
  const host = CANONICAL_HOST || String(req.headers.host || "");
  const html = PLAIN_HOST_RE.test(host) ? manageHtml.replace(SHARE_IMAGE_RE, "$1https://" + host + "/") : manageHtml;
  res.setHeader("Cache-Control", "no-cache");
  res.type("html").send(html);
});

// Cache policy: Vite emits content-hashed, immutable build assets under
// dist/assets/ — cache them for a year so client-side navigations and repeat
// visits never re-request them (the max-age=0 default forced a revalidation
// round-trip for every asset on each full navigation). HTML must always
// revalidate so a new deploy is picked up immediately — a stale index.html would
// reference deleted asset hashes.
const ONE_YEAR = 60 * 60 * 24 * 365;
app.use(express.static(distPath, {
  setHeaders(res, filePath) {
    // HTML, the app-mode service worker, its manifest and version.json (the installed
    // app's "is there a newer publish?" check) must always revalidate so an installed
    // app picks up a new deploy (the SW itself versions the cached assets).
    if (
      filePath.endsWith(".html") ||
      filePath.endsWith("sw.js") ||
      filePath.endsWith(".webmanifest") ||
      filePath.endsWith("version.json")
    ) {
      res.setHeader("Cache-Control", "no-cache");
    } else if (filePath.includes(path.sep + "assets" + path.sep)) {
      res.setHeader("Cache-Control", "public, max-age=" + ONE_YEAR + ", immutable");
    }
  },
}));

// Static prerendering emits dist/<route>/index.html for EXACTLY the valid routes
// (home + child pages + published blog — see getRoutes()). express.static (above)
// serves those directly. For any unmatched path, try the nested prerendered index
// (cold loads of /about, /blog/:slug); if none exists the path is genuinely unknown,
// so serve the prerendered dist/404.html with a real 404 status — NOT the homepage
// shell — so crawlers see a hard not-found instead of a soft-404. The { root } option
// constrains sendFile to distPath (no path traversal); no-cache keeps HTML
// always-revalidated like the static index files above.
app.get("*", (req, res) => {
  const rel = req.path.replace(/^\/+/, "");
  const htmlOpts = { root: distPath, headers: { "Cache-Control": "no-cache" } };
  res.sendFile(path.join(rel, "index.html"), htmlOpts, (err) => {
    if (err) {
      res.status(404).sendFile("404.html", htmlOpts, (err2) => {
        if (err2) res.status(404).send("Not found");
      });
    }
  });
});

app.listen(PORT, function() {
  console.log("[server] Server running on port " + PORT);
  if (!process.env.RESEND_API_KEY) {
    console.warn("[server] RESEND_API_KEY not set - email notifications disabled");
  }
});
