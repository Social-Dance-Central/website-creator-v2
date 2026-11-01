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
//   core#setup, forms, core#health, live-scores, app-backend-health, push#push-send,
//   reminders, push#push-dispatch, wristband-profile, core#static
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
//  - generateServerJs() then fills in the eight `/*SCAFFOLD:<NAME>*/ <default>`
//    markers with JSON.stringify()'d, site-specific values (the defaults "", [] and {}
//    are what tsc sees; types.d.ts types the baked shapes as optional).
//
// server-js-snapshot.test.ts pins the assembled program byte for byte: a change to what
// exported sites run updates that snapshot (`npx vitest run <that file> -u`; review the
// diff). Behaviour is covered by express-server.runtime.test.ts (boots the real
// server.js) plus the block tests that evaluate one part (app-backend-health, app-push,
// wristband-profile). Marker blocks (`// ---APP_PUSH_START---` etc.) inside parts are
// what those tests cut out of the assembled program.
import { distPath } from "./wristband-profile.mjs";

// Imported once in the setup part (one import block in server.js); used by other parts.
export { createECDH, existsSync, express, path };

// ---SERVER_PART:setup---
import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { createECDH } from "crypto";
import { existsSync } from "fs";

export const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const app = express();
// Behind Railway's reverse proxy: trust exactly one hop so req.ip resolves to the real
// visitor address (the entry Railway appends to X-Forwarded-For) rather than the proxy
// socket. Required for the per-IP form rate limiter below to bucket visitors individually;
// "1" (not "true") prevents a client from spoofing X-Forwarded-For to evade the limiter.
app.set("trust proxy", 1);
const PORT = process.env.PORT || 3000;

// Security headers, set on EVERY response (static assets, API, canonical redirects,
// 404s) since this runs first and just decorates res before calling next(). helmet is
// deliberately kept out of exported sites (it's an editor-only dependency), so these are
// set by hand — the same protections the editor/API server gets from helmet, minus CSP.
// CSP is intentionally omitted: site owners paste arbitrary third-party embeds
// (TicketTailor, Billetweb, maps, analytics, custom HTML/Script blocks) that can already
// run JS, so a host allow-list only broke legitimate widgets (matches server/web).
app.use(function (req, res, next) {
  // Force HTTPS for a year; Railway terminates TLS at the edge and serves HTTPS.
  res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  // Stop browsers MIME-sniffing a response away from its declared Content-Type.
  res.setHeader("X-Content-Type-Options", "nosniff");
  // Clickjacking guard: only same-origin pages may frame this site.
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  // Don't leak full URLs (path + query) as the Referer to other origins.
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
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
// check must return 200), and Railway's own *.railway.app hosts (internal health checks +
// the default deploy domain).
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
