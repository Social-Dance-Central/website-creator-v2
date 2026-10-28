// Runtime program copied into every exported website as server.js. It runs
// standalone under plain Node in the GENERATED project (no build/typecheck
// step of its own — see server-dist/worker/templates copy in `npm run build`),
// so it is real, syntactically valid ESM rather than a fragment of a TS
// template literal. The five `/*SCAFFOLD:...*/` comment markers below are
// substitution points: generateServerJs() (scaffold.ts) reads this file and
// replaces each marker + its placeholder default with a JSON.stringify()'d,
// site-specific value (canonical host, canonical-host path excludes, the
// form-notification recipient allowlist, the per-section form configs and the
// app's live-scores URL)
// before shipping it as server.js. The placeholder defaults ("", [], {}) are
// only ever seen if this file is read without going through generateServerJs.
// Exercise changes with server/worker/templates/__tests__/scaffold.test.ts
// (generateServerJs describe block).
//
// generateServerJs() strips everything above this line before shipping the
// file as server.js — EXPRESS_SERVER_BODY_START marks where the shipped
// output begins, so this header never leaks into the exported site.
// ---EXPRESS_SERVER_BODY_START---
import express from "express";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const app = express();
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

app.use(express.json({ limit: "10mb" }));

// The set of email addresses this site is allowed to notify — one per form section's
// configured recipient, baked in at export time. The submit-form handler will only send to
// an address in this set, so a crafted request cannot turn the customer's verified sending
// domain into an open relay to an arbitrary recipient. Empty = no form recipient configured.
const ALLOWED_RECIPIENTS = new Set(/*SCAFFOLD:ALLOWED_RECIPIENTS*/ []);
const FORM_CONFIGS = /*SCAFFOLD:FORM_CONFIGS*/ {};

// Escape user-controlled text before interpolating it into the notification email HTML, so a
// submitted field label/value (or the form/page title) cannot inject markup into the mail.
function escapeHtml(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

// Minimal in-memory per-IP rate limiter (5 submissions / 15 min fixed window), mirroring
// the editor server's formLimiter. Store one bounded counter per active IP and periodically
// discard expired entries so blocked requests and one-time visitors cannot grow memory forever.
const FORM_WINDOW_MS = 15 * 60 * 1000;
const FORM_MAX = 5;
const formHits = new Map();
let formRequestsSinceSweep = 0;

function sweepExpiredFormHits(now) {
  formRequestsSinceSweep += 1;
  if (formRequestsSinceSweep < 100) return;

  formRequestsSinceSweep = 0;
  for (const [key, entry] of formHits) {
    if (entry.resetAt <= now) formHits.delete(key);
  }
}

function formRateLimited(ip) {
  const key = ip || "unknown";
  const now = Date.now();
  sweepExpiredFormHits(now);

  const entry = formHits.get(key);
  if (!entry || entry.resetAt <= now) {
    if (formHits.size >= 10000 && !formHits.has(key)) return true;
    formHits.set(key, { count: 1, resetAt: now + FORM_WINDOW_MS });
    return false;
  }

  if (entry.count >= FORM_MAX) return true;

  entry.count += 1;
  return false;
}

app.post("/api/v1/submit-form", async (req, res) => {
  try {
    if (formRateLimited(req.ip)) {
      return res.status(429).json({ error: "Too many form submissions" });
    }

    const { sectionId, formData } = req.body || {};
    const config = typeof sectionId === "string" && Object.hasOwn(FORM_CONFIGS, sectionId) ? FORM_CONFIGS[sectionId] : null;
    if (!config) return res.status(404).json({ error: "Form not found" });
    const { notificationEmail, emailSubject, formTitle, fields = [], pageTitle } = config;

    // Reject malformed payloads before doing any work.
    if (typeof formData !== "object" || formData === null || Array.isArray(formData)) {
      return res.status(400).json({ error: "Invalid form data" });
    }
    if (Object.keys(formData).length > 100 || Object.entries(formData).some(([key, value]) =>
      !fields.some(f => f.id === key) || !(value == null || typeof value === "boolean" ||
        (typeof value === "number" && Number.isFinite(value)) ||
        (typeof value === "string" && value.length <= 10000) ||
        (Array.isArray(value) && value.length <= 100 && value.every(v => typeof v === "string" && v.length <= 1000)))) ||
      fields.some(f => f.required && (formData[f.id] == null || formData[f.id] === "" || formData[f.id] === false))) {
      return res.status(400).json({ error: "Invalid form values" });
    }

    // Only ever send to an address this site configured. An empty allowlist means no form
    // recipient is configured, so we log and succeed without sending (same as before).
    const recipient = typeof notificationEmail === "string" ? notificationEmail.trim().toLowerCase() : "";
    if (!recipient || ALLOWED_RECIPIENTS.size === 0) {
      console.log("Form received without configured email");
      return res.json({ success: true });
    }
    if (!ALLOWED_RECIPIENTS.has(recipient)) {
      console.warn("Rejected form submission to non-allowlisted recipient");
      return res.status(403).json({ error: "Recipient not allowed" });
    }

    const RESEND_API_KEY = process.env.RESEND_API_KEY;
    const RESEND_FROM_EMAIL = process.env.RESEND_FROM_EMAIL || "noreply@socialdancecentral.com";

    if (!RESEND_API_KEY) {
      console.warn("RESEND_API_KEY not configured - form data logged only");
      return res.status(503).json({ success: false, error: "Form delivery is temporarily unavailable" });
    }

    const rows = (fields && fields.length)
      ? fields.map(f => ({ label: f.label, value: formData?.[f.id] }))
      : Object.entries(formData || {}).map(([k, v]) => ({ label: k, value: v }));

    const emailBody = rows
      .map(({ label, value }) => {
        const displayValue = Array.isArray(value) ? value.join(", ") : (value || "N/A");
        return "<p><strong>" + escapeHtml(label) + ":</strong> " + escapeHtml(displayValue) + "</p>";
      })
      .join("");

    // The subject is a plain-text mail header (not HTML), so it is used unescaped; only the
    // HTML body below is escaped.
    const safeFormTitle = escapeHtml(formTitle || "Form Submission");
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      signal: AbortSignal.timeout(10000),
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer " + RESEND_API_KEY,
      },
      body: JSON.stringify({
        from: RESEND_FROM_EMAIL,
        to: recipient,
        subject: (typeof emailSubject === "string" && emailSubject) ? emailSubject : ("New submission: " + (formTitle || pageTitle || "Contact Form")),
        html: "<h2>" + safeFormTitle + "</h2>" +
          "<p>A new form submission was received:</p>" +
          emailBody +
          "<hr />" +
          "<p style=\"color: #666; font-size: 12px;\">Submitted at: " + new Date().toISOString() + "</p>",
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error("Resend API error:", errorText);
      return res.status(500).json({ error: "Failed to send email notification" });
    }

    res.json({ success: true });
  } catch (error) {
    console.error("Form submission error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

app.get("/api/health", (req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

// Teams & scores live scoreboard (editor: Schedule tab → Teams → "Publish scores"). The
// editor writes the team points to one small JSON object on the media CDN; the installed
// app polls this same-origin route, so the media bucket needs no CORS. The ?b= bucket
// changes every 10s, so the CDN copy is never more than ~10s old whatever its cache rules,
// and the 5s memo (one shared in-flight request) keeps a crowd of phones to one upstream
// fetch per instance. Not an app, or Teams & scores off → baked "" → 404; never published
// → 204; upstream down → the last good copy.
const LIVE_SCORES_URL = /*SCAFFOLD:LIVE_SCORES_URL*/ "";
let liveScores = { at: 0, body: "", pending: null };
function refreshLiveScores() {
  if (!liveScores.pending) {
    const now = Date.now();
    liveScores.pending = fetch(LIVE_SCORES_URL + "?b=" + Math.floor(now / 10000), { signal: AbortSignal.timeout(4000) })
      .then(function (r) { return r.status === 404 ? "" : r.ok ? r.text() : liveScores.body; })
      .catch(function () { return liveScores.body; })
      .then(function (body) { liveScores = { at: Date.now(), body: body, pending: null }; });
  }
  return liveScores.pending;
}
app.get("/api/live-scores", async function (req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (!LIVE_SCORES_URL) return res.status(404).json({ error: "Not found" });
  if (Date.now() - liveScores.at > 5000) await refreshLiveScores();
  if (!liveScores.body) return res.status(204).end();
  res.type("application/json").send(liveScores.body);
});

const distPath = path.join(__dirname, "dist");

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
