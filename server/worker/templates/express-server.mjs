// Runtime program copied into every exported website as server.js. It runs
// standalone under plain Node in the GENERATED project (no build/typecheck
// step of its own — see server-dist/worker/templates copy in `npm run build`),
// so it is real, syntactically valid ESM rather than a fragment of a TS
// template literal. The eight `/*SCAFFOLD:...*/` comment markers below are
// substitution points: generateServerJs() (scaffold.ts) reads this file and
// replaces each marker + its placeholder default with a JSON.stringify()'d,
// site-specific value (canonical host, canonical-host path excludes, the
// form-notification recipient allowlist, the per-section form configs, the
// app's live-scores URL, the app backend's public settings, the wristband
// profile page's look and the bookmark-reminder plan). With the Notifications
// plugin it also sends Web Push.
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
import { createECDH } from "crypto";
import { existsSync } from "fs";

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

// Same limit as JSON_BODY_LIMIT in server/web/app.ts (this template cannot import it).
app.use(express.json({ limit: "10mb" }));

// The set of email addresses this site is allowed to notify — one per form section's
// configured recipient, baked in at export time. The submit-form handler will only send to
// an address in this set, so a crafted request cannot turn the customer's verified sending
// domain into an open relay to an arbitrary recipient. Empty = no form recipient configured.
const ALLOWED_RECIPIENTS = new Set(/*SCAFFOLD:ALLOWED_RECIPIENTS*/ []);
const FORM_CONFIGS = /*SCAFFOLD:FORM_CONFIGS*/ {};

// The ONE HTML escaper of this file (form notification email + wristband profile page).
// Escape user-controlled text before interpolating it into HTML, so a submitted field
// label/value, the form/page title or a profile field cannot inject markup.
// Mirrors server/shared/html-escape.ts (this template is untyped and shipped verbatim, so it
// cannot import it); server/shared/__tests__/html-escape.test.ts keeps the two identical.
function escapeHtml(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

const RESEND_TIMEOUT_MS = 10000;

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
      signal: AbortSignal.timeout(RESEND_TIMEOUT_MS),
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
const LIVE_SCORES_BUCKET_MS = 10000;
const LIVE_SCORES_FETCH_TIMEOUT_MS = 4000;
let liveScores = { at: 0, body: "", pending: null };
function refreshLiveScores() {
  if (!liveScores.pending) {
    const now = Date.now();
    liveScores.pending = fetch(LIVE_SCORES_URL + "?b=" + Math.floor(now / LIVE_SCORES_BUCKET_MS), { signal: AbortSignal.timeout(LIVE_SCORES_FETCH_TIMEOUT_MS) })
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

// Festival app backend (Admin → App backend in the editor): the festival's OWN Supabase
// project. Its public half (project URL, anon key, VAPID public key) is baked in at export;
// its secrets live only in this service's Railway variables:
//   APP_SUPABASE_SERVICE_KEY  the project's service_role / secret key   (secret)
//   VAPID_PRIVATE_KEY         push signing key generated in the editor (secret)
//   VAPID_SUBJECT             optional "mailto:…" / "https://…" contact  (not secret)
// Read with bracket notation: Railpack treats dot-notation process.env reads as required
// build-time secrets. Nothing here ever calls the editor.
const APP_BACKEND = /*SCAFFOLD:APP_BACKEND*/ {};

// ---APP_BACKEND_HEALTH_START---
// GET /api/v1/app-backend/health — the editor's "Check setup" checklist, run from this
// server against the festival project. Never returns a secret or a response body from
// Supabase; only ok/fail codes. Self-contained (deps injected) so the scaffold tests can
// run it with a mocked fetch.
async function appBackendHealth(config, env, deps) {
  const HOSTED = /^https:\/\/[a-z0-9]{20}\.supabase\.co$/;
  const LOCAL = /^http:\/\/(127\.0\.0\.1|localhost):54321$/;
  const TIMEOUT_MS = 5000;
  const items = [];
  const add = function (id, status, code, message, detail) {
    const item = { id: id, status: status, code: code, message: message };
    if (detail !== undefined) item.detail = detail;
    items.push(item);
  };
  const keyHeaders = function (key) {
    const headers = { apikey: key, Accept: "application/json" };
    if (key.split(".").length === 3) headers.Authorization = "Bearer " + key;
    return headers;
  };
  const jwtRole = function (key) {
    try { return JSON.parse(Buffer.from(key.split(".")[1] || "", "base64url").toString("utf8")).role || null; } catch { return null; }
  };
  // One time-boxed call; redirects are never followed and parsed bodies are truncated at 256 KB.
  const call = async function (url, init) {
    try {
      const res = await deps.fetch(url, Object.assign({ redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS) }, init));
      const text = (await res.text()).slice(0, 262144);
      let json = null;
      try { json = text ? JSON.parse(text) : null; } catch { json = null; }
      return { status: res.status, json: json };
    } catch (error) {
      return { status: 0, json: null, error: error && error.name === "TimeoutError" ? "timeout" : "network" };
    }
  };
  const httpFail = function (id, r, what) {
    if (r.status === 0) return add(id, "fail", r.error, what + (r.error === "timeout" ? ": the project did not answer in time." : ": the project could not be reached."));
    if (r.status >= 300 && r.status < 400) return add(id, "fail", "redirect", what + ": the project answered with a redirect.", "HTTP " + r.status);
    if (r.status === 401 || r.status === 403) return add(id, "fail", "rejected", what + ": the project rejected the key.", "HTTP " + r.status);
    return add(id, "fail", "http_error", what + ": unexpected answer from the project.", "HTTP " + r.status);
  };
  const skip = function (id, message) { add(id, "skip", "skipped", message); };
  const result = {
    configured: false,
    notifications: config.notifications === true,
    expectedSchemaVersion: config.expectedSchemaVersion || null,
    checkedAt: new Date().toISOString(),
    items: items,
  };

  const url = typeof config.url === "string" ? config.url : "";
  const anonKey = typeof config.anonKey === "string" ? config.anonKey : "";
  if (!(HOSTED.test(url) || LOCAL.test(url)) || !anonKey) {
    add("config", "fail", "not_configured", "This site was published without an app backend (Admin → App backend: project URL and public key), or app mode is off.");
    ["service_key", "anon_key", "anonymous_sign_ins", "email_sign_in", "schema", "rls", "push_keys"].forEach(function (id) { skip(id, "Needs the app backend settings."); });
    return result;
  }
  result.configured = true;
  add("config", "ok", "ok", "The app backend is set for this site.", url);

  const serviceKey = String(env["APP_SUPABASE_SERVICE_KEY"] || "").trim();
  const serviceIsPublic = serviceKey.indexOf("sb_publishable_") === 0 || jwtRole(serviceKey) === "anon";
  const [users, settings] = await Promise.all([
    serviceKey && !serviceIsPublic ? call(url + "/auth/v1/admin/users?page=1&per_page=1", { headers: keyHeaders(serviceKey) }) : null,
    call(url + "/auth/v1/settings", { headers: keyHeaders(anonKey) }),
  ]);

  // Service key (Railway: APP_SUPABASE_SERVICE_KEY): only a secret key may list auth users.
  let serviceOk = false;
  if (!serviceKey) add("service_key", "fail", "missing", "Set APP_SUPABASE_SERVICE_KEY in this site's Railway variables (the project's service_role / secret key), then redeploy.");
  else if (serviceIsPublic) add("service_key", "fail", "not_secret", "APP_SUPABASE_SERVICE_KEY holds a PUBLIC key. Use the project's service_role / secret key.");
  else if (users.status === 200) { serviceOk = true; add("service_key", "ok", "ok", "The service key is valid."); }
  else httpFail("service_key", users, "Service key");

  // Public key + what the project allows (Authentication → Sign In / Providers).
  if (settings.status === 200 && settings.json && typeof settings.json === "object") {
    add("anon_key", "ok", "ok", "The public key is valid.");
    const external = settings.json.external || {};
    if (external.anonymous_users === true) add("anonymous_sign_ins", "ok", "ok", "Anonymous sign-ins are enabled.");
    else if (external.anonymous_users === false) add("anonymous_sign_ins", "fail", "disabled", "Anonymous sign-ins are disabled. Enable them under Authentication → Sign In / Providers.");
    else add("anonymous_sign_ins", "fail", "unknown", "Could not confirm anonymous sign-ins. Check Authentication → Sign In / Providers.");
    if (external.email === true) add("email_sign_in", "ok", "ok", "Email sign-in is enabled (organizers sign in with an emailed code).");
    else add("email_sign_in", "fail", "disabled", "Email sign-in is disabled. Enable the Email provider so organizers can sign in with a code.");
  } else {
    httpFail("anon_key", settings, "Public key");
    skip("anonymous_sign_ins", "Needs a valid public key.");
    skip("email_sign_in", "Needs a valid public key.");
  }

  // Schema version + RLS on every app table (both need the service key).
  if (!serviceOk) {
    skip("schema", "Needs a valid service key.");
    skip("rls", "Needs a valid service key.");
  } else {
    const [version, rls] = await Promise.all([
      call(url + "/rest/v1/app_schema_version?select=version&order=version.desc&limit=1", { headers: keyHeaders(serviceKey) }),
      call(url + "/rest/v1/rpc/app_rls_status", { method: "POST", headers: Object.assign(keyHeaders(serviceKey), { "Content-Type": "application/json" }), body: "{}" }),
    ]);
    const expected = config.expectedSchemaVersion;
    const found = version.status === 200 && Array.isArray(version.json) && version.json[0] && typeof version.json[0].version === "number" ? version.json[0].version : null;
    if (found !== null && found === expected) add("schema", "ok", "ok", "The app schema is installed (version " + found + ").", String(found));
    else if (found !== null && found < expected) add("schema", "fail", "outdated", "The app schema is out of date (version " + found + ", expected " + expected + "). Run the latest setup SQL.", String(found));
    else if (found !== null) add("schema", "fail", "newer", "The app schema (version " + found + ") is newer than this site expects (" + expected + "). Republish the site.", String(found));
    else if (version.status === 200 || version.status === 404) add("schema", "fail", "missing", "The app tables are missing. Run the setup SQL in the project's SQL editor.");
    // The key passed the auth check above, so a 403 here is a missing table grant
    // (Supabase no longer grants new tables to service_role automatically).
    else if (version.status === 403) add("schema", "fail", "no_access", "The service key may not read the app tables. Run the latest setup SQL in the project's SQL editor.", "HTTP 403");
    else httpFail("schema", version, "Schema");

    if (rls.status === 200 && Array.isArray(rls.json)) {
      const on = new Map(rls.json.map(function (r) { return [r && r.table_name, r && r.rls_enabled === true]; }));
      const tables = Array.isArray(config.tables) ? config.tables : [];
      const missing = tables.filter(function (t) { return !on.has(t); });
      const off = tables.filter(function (t) { return on.get(t) === false; });
      if (missing.length) add("rls", "fail", "missing_tables", "Some app tables are missing. Run the setup SQL.", missing.join(", "));
      else if (off.length) add("rls", "fail", "disabled", "Row-level security is OFF on some app tables. Run the setup SQL again.", off.join(", "));
      else add("rls", "ok", "ok", "Row-level security is on for every app table.");
    } else if (rls.status === 404) add("rls", "fail", "missing_function", "The RLS status function is missing. Run the setup SQL.");
    else httpFail("rls", rls, "Row-level security");
  }

  // Push keys: the editor bakes the public key; VAPID_PRIVATE_KEY must be its pair.
  const publicKey = typeof config.pushPublicKey === "string" ? config.pushPublicKey : "";
  const privateKey = String(env["VAPID_PRIVATE_KEY"] || "").trim();
  const subject = String(env["VAPID_SUBJECT"] || "").trim();
  if (!publicKey) add("push_keys", "fail", "missing_public", "No push keys yet. Generate them in Admin → App backend, then republish.");
  else if (!privateKey) add("push_keys", "fail", "missing_private", "Set VAPID_PRIVATE_KEY in this site's Railway variables, then redeploy.");
  else if (subject && !/^(mailto:\S+@\S+|https:\/\/\S+)$/.test(subject)) add("push_keys", "fail", "invalid_subject", "VAPID_SUBJECT must be a mailto: address or an https:// URL.");
  else {
    let derived = "";
    try {
      const scalar = Buffer.from(privateKey, "base64url");
      if (/^[A-Za-z0-9_-]{43}$/.test(privateKey) && scalar.length === 32) {
        const ecdh = deps.createECDH("prime256v1");
        ecdh.setPrivateKey(scalar);
        derived = ecdh.getPublicKey().toString("base64url");
      }
    } catch { derived = ""; }
    if (!derived) add("push_keys", "fail", "invalid_private", "VAPID_PRIVATE_KEY is not a valid push private key.");
    else if (derived !== publicKey) add("push_keys", "fail", "mismatch", "VAPID_PRIVATE_KEY does not match the push public key this site was published with. Copy the pair from the same generation, or regenerate and republish.");
    else add("push_keys", "ok", "ok", "The push key pair matches.");
  }
  return result;
}
// ---APP_BACKEND_HEALTH_END---

// Read-only, secret-free and fetched cross-origin by the editor's "Check setup", so any
// origin may read it (no credentials). One shared result per 30s and a per-IP window keep
// it from being used to hammer the festival project.
const HEALTH_WINDOW_MS = 15 * 60 * 1000;
const HEALTH_MAX = 30;
const healthHits = new Map();
let appBackendHealthMemo = { at: 0, body: null, pending: null };
function healthRateLimited(ip) {
  const key = ip || "unknown";
  const now = Date.now();
  if (healthHits.size > 10000) {
    for (const [k, entry] of healthHits) if (entry.resetAt <= now) healthHits.delete(k);
    if (healthHits.size > 10000 && !healthHits.has(key)) return true;
  }
  const entry = healthHits.get(key);
  if (!entry || entry.resetAt <= now) { healthHits.set(key, { count: 1, resetAt: now + HEALTH_WINDOW_MS }); return false; }
  entry.count += 1;
  return entry.count > HEALTH_MAX;
}
app.get("/api/v1/app-backend/health", async function (req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", "no-store");
  if (healthRateLimited(req.ip)) return res.status(429).json({ error: "Too many requests" });
  if (Date.now() - appBackendHealthMemo.at > 30000 || !appBackendHealthMemo.body) {
    if (!appBackendHealthMemo.pending) {
      appBackendHealthMemo.pending = appBackendHealth(APP_BACKEND, process.env, { fetch: fetch, createECDH: createECDH })
        .then(function (body) { appBackendHealthMemo = { at: Date.now(), body: body, pending: null }; })
        .catch(function () { appBackendHealthMemo.pending = null; });
    }
    await appBackendHealthMemo.pending;
  }
  if (!appBackendHealthMemo.body) return res.status(500).json({ error: "Health check failed" });
  res.json(appBackendHealthMemo.body);
});

// ---APP_PUSH_START---
// Notifications plugin (Admin → App mode → Plugins): push notifications from THIS server
// to the attendees' phones, with the site's own VAPID keys, through the browsers' push
// services (standard Web Push — no third-party messaging service). Organizers write
// announcements into the festival project from the editor's Notifications tab; this
// server sends every announcement whose publish time has come (a minute-by-minute
// timer, plus POST /api/v1/announcements/dispatch for "send now") and logs the result
// in announcement_deliveries. Subscriptions the push service no longer knows (404/410)
// are removed on the spot; only a push service REJECTING the message (400/401/403/413)
// counts up — our own timeouts, network errors, 429 and 5xx never do — and
// POST /api/v1/push/prune drops the ones that failed twice. Only the browsers' known
// push services are ever contacted (PUSH_ENDPOINT_RE); any other stored endpoint is
// deleted unsent. Every send and every pass is time-boxed, so one silent endpoint can
// never wedge the dispatcher, and a failing pass logs one rate-limited line. Both
// routes need an organizer's bearer token (verified against the festival project),
// never a password. The same pass also sends bookmark reminders (schema 7): the
// export bakes every session's start instant (deps.reminders, from APP_REMINDERS);
// each session starting within leadMinutes and not started yet is claimed in ONE
// statement (claim_session_reminders: a reminders_sent row per attendee who bookmarked
// it and has a subscription, only rows not recorded before come back) and only the
// claimed reminders are sent, through the same allowlisted, time-boxed send path, with
// a TTL that expires at the session's start. Self-contained (deps injected) so the
// scaffold tests run the exact shipped code with a mocked fetch and web-push.
const PUSH_TTL_SECONDS = 6 * 60 * 60;
const PUSH_CONCURRENCY = 16;
const PUSH_PAGE_SIZE = 1000;
const PUSH_BATCH = 10;
// web-push's socket timeout per send; the send itself is also abandoned a little later
// (a push service that trickles bytes keeps the socket "active").
const PUSH_CALL_TIMEOUT_MS = 15000;
const PUSH_SEND_TIMEOUT_MS = 10000;
const PUSH_SEND_DEADLINE_MS = PUSH_SEND_TIMEOUT_MS + 5000;
// A dispatch pass always settles within this, so the next timer tick can run again.
const PUSH_PASS_DEADLINE_MS = 5 * 60 * 1000;
// Web Push caps the encrypted record at 4096 bytes (FCM: 4 KB of payload); the JSON
// payload stays well below that after encryption overhead. The body is cut by BYTES.
const PUSH_PAYLOAD_MAX_BYTES = 3000;
// At most one "[push] … failed" log line per this interval (the timer runs every minute).
const PUSH_ERROR_LOG_INTERVAL_MS = 10 * 60 * 1000;
// The browsers' push services: FCM (Chrome, Edge on Android, Samsung, Opera),
// Mozilla autopush (Firefox: updates.push.services.mozilla.com), Apple (Safari:
// web.push.apple.com) and Windows WNS (*.notify.windows.com). Anything else is not a
// push service, so contacting it would be a blind request to an attacker-chosen host.
// Mirror of PUSH_ENDPOINT_RE in src/lib/public/attendee-api.ts and of the
// push_subscriptions_endpoint_push_service CHECK (supabase-app/migrations/0006_push_hardening.sql).
const PUSH_ENDPOINT_RE = /^https:\/\/(fcm\.googleapis\.com|([a-z0-9-]+\.)+push\.services\.mozilla\.com|([a-z0-9-]+\.)+push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)(:443)?\//;

function isAllowedPushEndpoint(endpoint) {
  return typeof endpoint === "string" && endpoint.length <= 1024 && PUSH_ENDPOINT_RE.test(endpoint);
}

/** The push message as JSON, at most PUSH_PAYLOAD_MAX_BYTES (UTF-8): the body is cut with "…". */
function buildPushPayload(announcement) {
  const message = { id: announcement.id, title: announcement.title, body: announcement.body || "", url: announcement.url || "/" };
  const size = function (m) { return Buffer.byteLength(JSON.stringify(m), "utf8"); };
  if (size(message) <= PUSH_PAYLOAD_MAX_BYTES) return JSON.stringify(message);
  // A link too long to travel even without the body: the tap opens the app instead.
  if (size(Object.assign({}, message, { body: "…" })) > PUSH_PAYLOAD_MAX_BYTES) message.url = "/";
  const chars = Array.from(message.body); // code points: never split a surrogate pair
  const cut = function (n) { return Object.assign({}, message, { body: chars.slice(0, n).join("") + "…" }); };
  let lo = 0;
  let hi = chars.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (size(cut(mid)) <= PUSH_PAYLOAD_MAX_BYTES) lo = mid; else hi = mid - 1;
  }
  return JSON.stringify(cut(lo));
}

/**
 * What a failed send means for the subscription: "gone" (404/410: delete it),
 * "rejected" (the push service refused this message: counts toward pruning) or
 * "transient" (timeout, network, 429, 5xx: our side or theirs, never the phone's fault).
 */
function pushFailureKind(error) {
  const status = error && typeof error.statusCode === "number" ? error.statusCode : 0;
  if (status === 404 || status === 410) return "gone";
  if (status === 400 || status === 401 || status === 403 || status === 413) return "rejected";
  return "transient";
}

/** Settles like `promise`, or rejects with a TimeoutError after `ms`. */
function withPushDeadline(promise, ms) {
  let timer = null;
  const expired = new Promise(function (_resolve, reject) {
    timer = setTimeout(function () { reject(Object.assign(new Error("timed out"), { name: "TimeoutError" })); }, ms);
  });
  return Promise.race([promise, expired]).finally(function () { clearTimeout(timer); });
}

function pushLimits(deps) {
  return Object.assign({ sendTimeoutMs: PUSH_SEND_TIMEOUT_MS, sendDeadlineMs: PUSH_SEND_DEADLINE_MS, passDeadlineMs: PUSH_PASS_DEADLINE_MS }, deps && deps.limits);
}

function pushConfigured(config, env) {
  return !!(config && config.notifications === true && typeof config.url === "string" && config.url && config.anonKey && config.pushPublicKey
    && String(env["APP_SUPABASE_SERVICE_KEY"] || "").trim() && String(env["VAPID_PRIVATE_KEY"] || "").trim());
}

function pushHeaders(key, extra) {
  const headers = { apikey: key, Authorization: "Bearer " + key, Accept: "application/json", "Content-Type": "application/json" };
  return Object.assign(headers, extra || {});
}

/** One time-boxed call to the festival project: { status, json, headers } (status 0 = unreachable). */
async function pushCall(deps, url, init) {
  try {
    const res = await deps.fetch(url, Object.assign({ redirect: "manual", signal: AbortSignal.timeout(PUSH_CALL_TIMEOUT_MS) }, init));
    const text = (await res.text()).slice(0, 1048576);
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { json = null; }
    return { status: res.status, json: json, headers: res.headers };
  } catch (error) {
    return { status: 0, json: null, headers: null, error: error && error.name === "TimeoutError" ? "timeout" : "network" };
  }
}

/** Is the bearer token a signed-in ORGANIZER of the festival project? (attendees are anonymous → false). */
async function verifyOrganizer(config, token, deps) {
  const value = String(token || "").trim();
  if (!value) return { ok: false, status: 401 };
  const r = await pushCall(deps, config.url + "/rest/v1/rpc/is_app_organizer", {
    method: "POST",
    headers: { apikey: config.anonKey, Authorization: "Bearer " + value, Accept: "application/json", "Content-Type": "application/json" },
    body: "{}",
  });
  if (r.status === 0) return { ok: false, status: 503 };
  if (r.status === 401) return { ok: false, status: 401 };
  if (r.status !== 200) return { ok: false, status: 403 };
  return r.json === true ? { ok: true } : { ok: false, status: 403 };
}

/** Every push subscription row (paged, PostgREST caps a page at 1000). */
async function loadSubscriptions(config, serviceKey, deps) {
  const rows = [];
  for (let from = 0; ; from += PUSH_PAGE_SIZE) {
    const r = await pushCall(deps, config.url + "/rest/v1/push_subscriptions?select=id,endpoint,p256dh,auth,failed_count&order=created_at.asc", {
      headers: pushHeaders(serviceKey, { Range: from + "-" + (from + PUSH_PAGE_SIZE - 1), "Range-Unit": "items" }),
    });
    if (r.status !== 200 && r.status !== 206) throw new Error("subscriptions_" + (r.status === 0 ? r.error : "http_" + r.status));
    const page = Array.isArray(r.json) ? r.json : [];
    rows.push(...page);
    if (page.length < PUSH_PAGE_SIZE) return rows;
  }
}

/**
 * Deliver each job ({ sub, payload, ttl }) to its subscription row: drops dead endpoints,
 * counts the rest. A subscription's jobs (two reminders at once) go out one after the
 * other from one worker; once it is removed its remaining jobs count as failed, unsent.
 */
async function sendToSubscriptions(config, env, jobs, deps) {
  const serviceKey = String(env["APP_SUPABASE_SERVICE_KEY"] || "").trim();
  const vapidDetails = {
    subject: String(env["VAPID_SUBJECT"] || "").trim() || "mailto:noreply@socialdancecentral.com",
    publicKey: config.pushPublicKey,
    privateKey: String(env["VAPID_PRIVATE_KEY"] || "").trim(),
  };
  const limits = pushLimits(deps);
  const summary = { total: jobs.length, sent: 0, failed: 0, removed: 0 };
  const bySubscription = new Map();
  for (const job of jobs) {
    if (!bySubscription.has(job.sub.id)) bySubscription.set(job.sub.id, { sub: job.sub, items: [] });
    bySubscription.get(job.sub.id).items.push(job);
  }
  const queue = Array.from(bySubscription.values());
  let next = 0;
  const worker = async function () {
    while (next < queue.length) {
      const { sub, items } = queue[next++];
      const target = config.url + "/rest/v1/push_subscriptions?id=eq." + encodeURIComponent(sub.id);
      const remove = function () { return pushCall(deps, target, { method: "DELETE", headers: pushHeaders(serviceKey, { Prefer: "return=minimal" }) }); };
      if (!isAllowedPushEndpoint(sub.endpoint)) {
        // Not a browser push service (stored before schema 6 enforced the list): never contact it.
        summary.failed += items.length;
        summary.removed += 1;
        await remove();
        continue;
      }
      let failedCount = Number(sub.failed_count) || 0;
      for (let i = 0; i < items.length; i += 1) {
        try {
          await withPushDeadline(deps.webpush.sendNotification(
            { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
            items[i].payload,
            { vapidDetails: vapidDetails, TTL: items[i].ttl, urgency: "high", timeout: limits.sendTimeoutMs },
          ), limits.sendDeadlineMs);
          summary.sent += 1;
        } catch (error) {
          summary.failed += 1;
          const kind = pushFailureKind(error);
          if (kind === "gone") {
            summary.removed += 1;
            summary.failed += items.length - i - 1;
            await remove();
            break;
          } else if (kind === "rejected") {
            failedCount += 1;
            await pushCall(deps, target, { method: "PATCH", headers: pushHeaders(serviceKey, { Prefer: "return=minimal" }), body: JSON.stringify({ failed_count: failedCount }) });
          }
        }
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(PUSH_CONCURRENCY, queue.length) }, worker));
  return summary;
}

/** Send one announcement to every subscription; drops dead endpoints, counts the rest. */
async function sendToAll(config, env, announcement, deps) {
  const serviceKey = String(env["APP_SUPABASE_SERVICE_KEY"] || "").trim();
  const payload = buildPushPayload(announcement);
  const subscriptions = await loadSubscriptions(config, serviceKey, deps);
  return sendToSubscriptions(config, env, subscriptions.map(function (sub) { return { sub: sub, payload: payload, ttl: PUSH_TTL_SECONDS }; }), deps);
}

/**
 * Send every announcement whose publish_at has come and that no one sent yet. Each one
 * is claimed first (sent_at set only where still null, representation returned), so two
 * server instances never send the same announcement twice.
 */
async function dispatchDueAnnouncements(config, env, deps) {
  const serviceKey = String(env["APP_SUPABASE_SERVICE_KEY"] || "").trim();
  const nowIso = new Date(deps.now ? deps.now() : Date.now()).toISOString();
  const due = await pushCall(deps, config.url + "/rest/v1/announcements?select=id,title,body,url,publish_at&sent_at=is.null&publish_at=lte." + encodeURIComponent(nowIso) + "&order=publish_at.asc&limit=" + PUSH_BATCH, {
    headers: pushHeaders(serviceKey),
  });
  if (due.status !== 200 || !Array.isArray(due.json)) return { ok: false, error: pushErrorCode("announcements", due), results: [] };
  const results = [];
  const errors = [];
  for (const announcement of due.json) {
    const claim = await pushCall(deps, config.url + "/rest/v1/announcements?id=eq." + encodeURIComponent(announcement.id) + "&sent_at=is.null", {
      method: "PATCH",
      headers: pushHeaders(serviceKey, { Prefer: "return=representation" }),
      body: JSON.stringify({ sent_at: nowIso }),
    });
    if (claim.status !== 200) errors.push(pushErrorCode("claim", claim));
    // 200 with no row: another instance claimed it first.
    if (claim.status !== 200 || !Array.isArray(claim.json) || claim.json.length === 0) continue;
    let summary;
    try {
      summary = await sendToAll(config, env, announcement, deps);
    } catch (error) {
      const code = error && typeof error.message === "string" && /^subscriptions_[a-z0-9_]+$/.test(error.message) ? error.message : "send_failed";
      errors.push(code);
      summary = { total: 0, sent: 0, failed: 0, removed: 0 };
    }
    const log = await pushCall(deps, config.url + "/rest/v1/announcement_deliveries", {
      method: "POST",
      headers: pushHeaders(serviceKey, { Prefer: "resolution=merge-duplicates,return=minimal" }),
      body: JSON.stringify({ announcement_id: announcement.id, sent: summary.sent, failed: summary.failed, finished_at: new Date().toISOString() }),
    });
    if (log.status < 200 || log.status >= 300) errors.push(pushErrorCode("delivery_log", log));
    results.push({ id: announcement.id, title: announcement.title, total: summary.total, sent: summary.sent, failed: summary.failed, removed: summary.removed });
  }
  return errors.length ? { ok: true, results: results, errors: errors } : { ok: true, results: results };
}

/** A log-safe code for a failed project call ("claim_http_401", "announcements_timeout"); never a key, token or URL. */
function pushErrorCode(step, r) {
  return step + "_" + (r.status === 0 ? r.error || "network" : "http_" + r.status);
}

// Bookmark reminders. claim_session_reminders reads at most this many sessions per call.
const REMINDER_SESSIONS_PER_PASS = 200;
// Attendees per subscription lookup: ≤ 10 subscriptions each stays under PostgREST's 1000-row page.
const REMINDER_USERS_PER_QUERY = 50;
const REMINDER_USER_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Mirror of BOOKMARK_KEY_RE (server/shared/session-reminders.ts) and the bookmarks_session_key CHECK.
const REMINDER_KEY_RE = /^[A-Za-z0-9_.:-]{1,100}\/[A-Za-z0-9_.:-]{1,99}$/;

function hasReminders(plan) {
  return !!(plan && Array.isArray(plan.sessions) && plan.sessions.length > 0 && Number(plan.leadMinutes) > 0);
}

/**
 * The sessions to remind about at `now`: starting within the plan's lead time and not
 * started yet. Any pass in that window catches a session (a missed minute or a restart
 * only makes the reminder later, never twice); once a session has started it is never
 * reminded.
 */
function dueReminderSessions(plan, now) {
  if (!hasReminders(plan)) return [];
  const lead = Number(plan.leadMinutes) * 60 * 1000;
  return plan.sessions
    .filter(function (s) { return s && typeof s.key === "string" && REMINDER_KEY_RE.test(s.key) && typeof s.at === "number" && s.at > now && s.at - now <= lead; })
    .slice(0, REMINDER_SESSIONS_PER_PASS);
}

/** The reminder push (byte-capped like an announcement): never an announcement id, so a tap opens the schedule's page. */
function buildReminderPayload(session) {
  return buildPushPayload({ id: "reminder:" + session.key, title: String(session.title || ""), body: String(session.body || ""), url: typeof session.url === "string" ? session.url : "/" });
}

/**
 * Remind every attendee who bookmarked a session starting soon. Claim first, send
 * after: claim_session_reminders records each (attendee, session) once and returns
 * only the new rows, so concurrent instances and restarts never send twice.
 */
async function dispatchDueReminders(config, env, deps) {
  const now = deps.now ? deps.now() : Date.now();
  const due = dueReminderSessions(deps.reminders, now);
  const result = { ok: true, sessions: due.length, claimed: 0, sent: 0, failed: 0, removed: 0 };
  if (!due.length) return result;
  const serviceKey = String(env["APP_SUPABASE_SERVICE_KEY"] || "").trim();
  const claim = await pushCall(deps, config.url + "/rest/v1/rpc/claim_session_reminders", {
    method: "POST",
    headers: pushHeaders(serviceKey),
    body: JSON.stringify({ p_session_ids: due.map(function (s) { return s.key; }) }),
  });
  if (claim.status !== 200 || !Array.isArray(claim.json)) return Object.assign(result, { ok: false, error: pushErrorCode("reminder_claim", claim) });
  const bySession = new Map(due.map(function (s) { return [s.key, s]; }));
  const claimed = claim.json.filter(function (r) { return r && REMINDER_USER_ID_RE.test(String(r.user_id)) && bySession.has(r.session_id); });
  result.claimed = claimed.length;
  if (!claimed.length) return result;

  const errors = [];
  const users = Array.from(new Set(claimed.map(function (r) { return String(r.user_id).toLowerCase(); })));
  const subscriptionsOf = new Map();
  for (let i = 0; i < users.length; i += REMINDER_USERS_PER_QUERY) {
    const chunk = users.slice(i, i + REMINDER_USERS_PER_QUERY);
    const r = await pushCall(deps, config.url + "/rest/v1/push_subscriptions?select=id,user_id,endpoint,p256dh,auth,failed_count&user_id=in.(" + chunk.join(",") + ")", {
      headers: pushHeaders(serviceKey),
    });
    if ((r.status !== 200 && r.status !== 206) || !Array.isArray(r.json)) {
      errors.push(pushErrorCode("reminder_subscriptions", r));
      continue;
    }
    for (const sub of r.json) {
      const owner = String(sub && sub.user_id).toLowerCase();
      if (!subscriptionsOf.has(owner)) subscriptionsOf.set(owner, []);
      subscriptionsOf.get(owner).push(sub);
    }
  }
  const jobs = [];
  for (const row of claimed) {
    const session = bySession.get(row.session_id);
    const payload = buildReminderPayload(session);
    // Push services drop the message once the session has started.
    const ttl = Math.max(1, Math.floor((session.at - now) / 1000));
    for (const sub of subscriptionsOf.get(String(row.user_id).toLowerCase()) || []) jobs.push({ sub: sub, payload: payload, ttl: ttl });
  }
  const summary = await sendToSubscriptions(config, env, jobs, deps);
  Object.assign(result, { sent: summary.sent, failed: summary.failed, removed: summary.removed });
  return errors.length ? Object.assign(result, { errors: errors }) : result;
}

/** The announcement pass's result with the reminder pass folded in (`reminders` + its error codes). */
function withReminderResult(result, reminders) {
  const out = Object.assign({}, result, {
    reminders: { sessions: reminders.sessions || 0, claimed: reminders.claimed || 0, sent: reminders.sent || 0, failed: reminders.failed || 0, removed: reminders.removed || 0 },
  });
  const codes = (result.errors || []).concat(reminders.ok ? reminders.errors || [] : [reminders.error || "reminders_failed"]);
  if (codes.length) out.errors = codes;
  return out;
}

/**
 * The dispatcher behind the minute timer and "send now": at most one pass at a time,
 * and every pass settles within passDeadlineMs (a pass still running then is left to
 * finish on its own — announcements and reminders are claimed before sending, so
 * nothing is sent twice). A pass sends due announcements, then due bookmark reminders
 * (when the export baked a reminder plan into deps.reminders). A failing pass logs ONE
 * line of error codes, at most once per PUSH_ERROR_LOG_INTERVAL_MS (the passes in
 * between are counted, not logged).
 */
function createDispatchRunner(config, env, deps) {
  const limits = pushLimits(deps);
  const log = deps.log || function (line) { console.error(line); };
  const clock = deps.now || Date.now;
  let pending = null;
  let lastLogAt = null;
  let unlogged = 0;
  const report = function (result) {
    const codes = (!result.ok ? [result.error || "failed"] : []).concat(result.errors || []);
    if (!codes.length) return;
    const now = clock();
    if (lastLogAt !== null && now - lastLogAt < PUSH_ERROR_LOG_INTERVAL_MS) { unlogged += 1; return; }
    const safe = Array.from(new Set(codes.map(function (c) { return /^[a-z0-9_]{1,60}$/.test(String(c)) ? String(c) : "error"; })));
    log("[push] announcement dispatch failed: " + safe.join(", ") + (unlogged ? " (+" + unlogged + " failing passes not logged)" : ""));
    lastLogAt = now;
    unlogged = 0;
  };
  return function runDispatch() {
    if (!pending) {
      let timer = null;
      const deadline = new Promise(function (resolve) {
        timer = setTimeout(function () { resolve({ ok: false, error: "pass_deadline", results: [] }); }, limits.passDeadlineMs);
      });
      const pass = Promise.resolve()
        .then(function () { return dispatchDueAnnouncements(config, env, deps); })
        .catch(function () { return { ok: false, error: "failed", results: [] }; })
        .then(function (result) {
          if (!hasReminders(deps.reminders)) return result;
          return Promise.resolve()
            .then(function () { return dispatchDueReminders(config, env, deps); })
            .catch(function () { return { ok: false, error: "reminders_failed" }; })
            .then(function (reminders) { return withReminderResult(result, reminders); });
        });
      pending = Promise.race([pass, deadline])
        .then(function (result) { report(result); return result; })
        .finally(function () { clearTimeout(timer); pending = null; });
    }
    return pending;
  };
}

/** Drop subscriptions that failed the last two sends; answer with what is left. */
async function pruneSubscriptions(config, env, deps) {
  const serviceKey = String(env["APP_SUPABASE_SERVICE_KEY"] || "").trim();
  const gone = await pushCall(deps, config.url + "/rest/v1/push_subscriptions?failed_count=gte.2&select=id", {
    method: "DELETE",
    headers: pushHeaders(serviceKey, { Prefer: "return=representation" }),
  });
  if (gone.status !== 200) return { ok: false, error: gone.status === 0 ? gone.error : "http_" + gone.status };
  const left = await pushCall(deps, config.url + "/rest/v1/push_subscriptions?select=id", {
    headers: pushHeaders(serviceKey, { Range: "0-0", "Range-Unit": "items", Prefer: "count=exact" }),
  });
  const range = left.headers && typeof left.headers.get === "function" ? left.headers.get("content-range") || "" : "";
  const remaining = /\/(\d+)$/.test(range) ? Number(/\/(\d+)$/.exec(range)[1]) : null;
  return { ok: true, removed: Array.isArray(gone.json) ? gone.json.length : 0, remaining: remaining };
}
// ---APP_PUSH_END---

const PUSH_ON = pushConfigured(APP_BACKEND, process.env);
let webpushLib = null;
if (PUSH_ON) {
  try { webpushLib = (await import("web-push")).default; } catch (error) { console.error("[push] web-push unavailable:", error && error.message); }
}
// Bookmark reminders (schema 7): every session's start instant + notification text, baked
// at export (server/worker/services/reminder-plan.ts); {} when reminders are off (no
// festival time zone, or the Notifications / My schedule plugin is off).
const APP_REMINDERS = /*SCAFFOLD:APP_REMINDERS*/ {};
const pushDeps = { fetch: fetch, webpush: webpushLib, reminders: APP_REMINDERS };
// One pass at a time, each time-boxed; a failing pass logs one rate-limited line (createDispatchRunner).
const runDispatch = PUSH_ON && webpushLib
  ? createDispatchRunner(APP_BACKEND, process.env, pushDeps)
  : function () { return Promise.resolve({ ok: false, error: "not_configured", results: [] }); };
const PUSH_FIRST_DISPATCH_DELAY_MS = 10000;
const PUSH_DISPATCH_INTERVAL_MS = 60000;
if (PUSH_ON && webpushLib) {
  // Scheduled announcements and bookmark reminders: checked every minute; the first pass shortly after boot.
  setTimeout(function () { runDispatch().catch(function () {}); }, PUSH_FIRST_DISPATCH_DELAY_MS).unref();
  setInterval(function () { runDispatch().catch(function () {}); }, PUSH_DISPATCH_INTERVAL_MS).unref();
}
// The editor calls these cross-origin with the organizer's bearer token: allow the preflight.
function pushCors(req, res, next) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Max-Age", "600");
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  next();
}
async function organizerOnly(req, res) {
  if (!PUSH_ON) { res.status(404).json({ error: "Notifications are not enabled on this site." }); return false; }
  if (healthRateLimited(req.ip)) { res.status(429).json({ error: "Too many requests" }); return false; }
  const auth = String(req.headers.authorization || "");
  const token = auth.indexOf("Bearer ") === 0 ? auth.slice(7) : "";
  const who = await verifyOrganizer(APP_BACKEND, token, pushDeps);
  if (!who.ok) { res.status(who.status).json({ error: who.status === 401 ? "Sign in as an organizer." : who.status === 403 ? "Only organizers can do this." : "The festival project could not be reached." }); return false; }
  return true;
}
app.options("/api/v1/announcements/dispatch", pushCors);
app.post("/api/v1/announcements/dispatch", pushCors, async function (req, res) {
  if (!(await organizerOnly(req, res))) return;
  res.json(await runDispatch());
});
app.options("/api/v1/push/prune", pushCors);
app.post("/api/v1/push/prune", pushCors, async function (req, res) {
  if (!(await organizerOnly(req, res))) return;
  res.json(await pruneSubscriptions(APP_BACKEND, process.env, pushDeps));
});

// Wristband profiles (app backend schema 2). The QR code printed on a festival
// wristband is a link to `/<wristband id>` on this host: a phone camera opens the
// attendee's public profile here, while the app's management scanner only reads the
// id out of the same text (src/lib/public/wristband-id.ts). The page is rendered on
// the server from the festival project's `public_profile()` RPC with the PUBLIC anon
// key — no client bundle, so it loads on the venue's weak wifi, and it never reveals
// more than the RPC returns (a public profile's name, photo, bio and links; nothing
// for private or unknown ids). PROFILE_PAGE is the site's look (name, colours, lang);
// it is `{}` unless the QR code wristbands plugin is on, which switches the route off.
const PROFILE_PAGE = /*SCAFFOLD:PROFILE_PAGE*/ {};

// ---WRISTBAND_PROFILE_START---
// Mirror of src/lib/public/wristband-id.ts (8 Crockford base32 characters, the last a
// check character): typed/scanned ids are canonicalised the same way the app does,
// and a slug whose check character does not match is left to the page routes.
const WRISTBAND_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const WRISTBAND_CHECK_WEIGHTS = [1, 3, 5, 7, 9, 11, 13];
function normalizeWristbandId(raw) {
  const id = String(raw || "").trim().replace(/[\s-]+/g, "").toUpperCase().replace(/[IL]/g, "1").replace(/O/g, "0");
  if (!/^[0-9A-HJKMNP-TV-Z]{8}$/.test(id)) return "";
  let sum = 0;
  for (let i = 0; i < 7; i += 1) sum += WRISTBAND_ALPHABET.indexOf(id[i]) * WRISTBAND_CHECK_WEIGHTS[i];
  return WRISTBAND_ALPHABET[sum % 32] === id[7] ? id : "";
}
const PROFILE_LOOKUP_TIMEOUT_MS = 5000;
// One time-boxed RPC call with the public key; never follows redirects, never throws.
// Returns { status: "ok", profile } | { status: "none" } | { status: "error" }.
async function lookupPublicProfile(config, id, deps) {
  const url = typeof config.url === "string" ? config.url : "";
  const anonKey = typeof config.anonKey === "string" ? config.anonKey : "";
  if (!url || !anonKey) return { status: "none" };
  const headers = { apikey: anonKey, "Content-Type": "application/json", Accept: "application/json" };
  if (anonKey.split(".").length === 3) headers.Authorization = "Bearer " + anonKey;
  try {
    const res = await deps.fetch(url + "/rest/v1/rpc/public_profile", {
      method: "POST", headers: headers, body: JSON.stringify({ p_wristband_id: id }),
      redirect: "manual", signal: AbortSignal.timeout(PROFILE_LOOKUP_TIMEOUT_MS),
    });
    if (res.status !== 200) return { status: "error", http: res.status };
    const rows = JSON.parse((await res.text()).slice(0, 65536));
    const row = Array.isArray(rows) ? rows[0] : null;
    if (!row || typeof row !== "object" || typeof row.name !== "string" || !row.name) return { status: "none" };
    const text = function (v, max) { return typeof v === "string" ? v.slice(0, max) : ""; };
    const https = function (v) { return typeof v === "string" && /^https:\/\//.test(v) && v.length <= 2048 ? v : ""; };
    return {
      status: "ok",
      profile: {
        name: text(row.name, 120),
        photoUrl: https(row.photo_url),
        bio: text(row.bio, 500),
        instagram: /^[A-Za-z0-9._]{1,30}$/.test(row.instagram || "") ? row.instagram : "",
        website: https(row.website),
      },
    };
  } catch {
    return { status: "error" };
  }
}
// The profile page: self-contained HTML in the site's colours, no scripts, no
// external assets but the photo. `state` is "ok" (profile), "none" (unknown or
// private) or "error" (the backend did not answer).
function renderProfilePage(page, state, profile, id) {
  const siteName = escapeHtml(page.siteName || "App");
  const lang = escapeHtml(page.lang || "en");
  const bg = escapeHtml(page.background || "#f5f1ee");
  const fg = escapeHtml(page.text || "#333333");
  const accent = escapeHtml(page.accent || "#1b62f3");
  const initial = profile && profile.name ? escapeHtml(Array.from(profile.name.trim())[0] || "").toUpperCase() : "";
  let body;
  if (state === "ok" && profile) {
    const links = [];
    if (profile.instagram) {
      links.push('<a class="link" rel="noopener" href="https://instagram.com/' + escapeHtml(profile.instagram) + '">@' + escapeHtml(profile.instagram) + "</a>");
    }
    if (profile.website) {
      let label = profile.website;
      try { label = new URL(profile.website).hostname; } catch { /* keep the url */ }
      links.push('<a class="link" rel="noopener nofollow" href="' + escapeHtml(profile.website) + '">' + escapeHtml(label) + "</a>");
    }
    body =
      (profile.photoUrl
        ? '<img class="photo" src="' + escapeHtml(profile.photoUrl) + '" alt="" width="160" height="160" />'
        : '<div class="photo initial" aria-hidden="true">' + initial + "</div>") +
      '<h1>' + escapeHtml(profile.name) + "</h1>" +
      (profile.bio ? '<p class="bio">' + escapeHtml(profile.bio) + "</p>" : "") +
      (links.length ? '<p class="links">' + links.join(" ") + "</p>" : "");
  } else if (state === "error") {
    body = '<h1>' + siteName + "</h1><p class=\"bio\">This profile could not be loaded right now. Please try again in a moment.</p>";
  } else {
    body = '<h1>' + siteName + "</h1><p class=\"bio\">This wristband has no public profile.</p>";
  }
  const title = state === "ok" && profile ? escapeHtml(profile.name) + " · " + siteName : siteName;
  return "<!DOCTYPE html>\n<html lang=\"" + lang + "\">\n<head>\n<meta charset=\"utf-8\" />\n" +
    "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\" />\n" +
    "<meta name=\"robots\" content=\"noindex\" />\n" +
    "<meta name=\"theme-color\" content=\"" + bg + "\" />\n" +
    "<link rel=\"canonical\" href=\"/" + escapeHtml(id) + "\" />\n" +
    "<title>" + title + "</title>\n" +
    "<style>" +
    "html{background:" + bg + ";color:" + fg + ";font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;-webkit-text-size-adjust:100%}" +
    "body{margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:32px 20px;box-sizing:border-box;text-align:center}" +
    "main{max-width:420px;width:100%}" +
    ".photo{width:160px;height:160px;border-radius:50%;object-fit:cover;margin:0 auto 20px;display:block;box-shadow:0 10px 30px rgba(0,0,0,.18)}" +
    ".initial{background:" + accent + ";color:#fff;font-size:64px;font-weight:700;line-height:160px}" +
    "h1{font-size:28px;line-height:1.2;margin:0 0 12px;overflow-wrap:anywhere}" +
    ".bio{font-size:17px;line-height:1.5;margin:0 0 16px;opacity:.85;white-space:pre-line;overflow-wrap:anywhere}" +
    ".links{display:flex;flex-wrap:wrap;gap:10px;justify-content:center;margin:0 0 28px}" +
    ".link{color:" + accent + ";font-weight:600;text-decoration:none;border:1px solid " + accent + ";border-radius:999px;padding:8px 16px}" +
    ".app{display:inline-block;margin-top:24px;background:" + accent + ";color:#fff;font-weight:600;text-decoration:none;border-radius:999px;padding:14px 26px}" +
    ".site{margin-top:28px;font-size:13px;opacity:.6}" +
    "</style>\n</head>\n<body>\n<main>\n" + body +
    '\n<a class="app" href="/">Open ' + siteName + "</a>\n" +
    '<p class="site">' + siteName + "</p>\n</main>\n</body>\n</html>\n";
}
// ---WRISTBAND_PROFILE_END---

// Per-IP window so the public lookup cannot be used to enumerate ids through this
// server (the ids are random too). Pages always win over ids: a prerendered route with
// the same path (dist/<slug>/index.html) is left to the static handlers below.
const PROFILE_WINDOW_MS = 10 * 60 * 1000;
const PROFILE_MAX = 120;
const profileHits = new Map();
function profileRateLimited(ip) {
  const key = ip || "unknown";
  const now = Date.now();
  if (profileHits.size > 10000) {
    for (const [k, entry] of profileHits) if (entry.resetAt <= now) profileHits.delete(k);
    if (profileHits.size > 10000 && !profileHits.has(key)) return true;
  }
  const entry = profileHits.get(key);
  if (!entry || entry.resetAt <= now) { profileHits.set(key, { count: 1, resetAt: now + PROFILE_WINDOW_MS }); return false; }
  entry.count += 1;
  return entry.count > PROFILE_MAX;
}
const distPath = path.join(__dirname, "dist");
app.get("/:wristbandId", async function (req, res, next) {
  if (!APP_BACKEND.url || !APP_BACKEND.anonKey || !PROFILE_PAGE.siteName) return next();
  const id = normalizeWristbandId(req.params.wristbandId);
  if (!id) return next();
  const slug = String(req.params.wristbandId).replace(/^\/+|\/+$/g, "");
  if (slug && !slug.includes("..") && existsSync(path.join(distPath, slug, "index.html"))) return next();
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("X-Robots-Tag", "noindex");
  if (profileRateLimited(req.ip)) return res.status(429).type("text/plain").send("Too many requests");
  const result = await lookupPublicProfile(APP_BACKEND, id, { fetch: fetch });
  if (result.status === "ok") return res.type("html").send(renderProfilePage(PROFILE_PAGE, "ok", result.profile, id));
  if (result.status === "error") return res.status(503).type("html").send(renderProfilePage(PROFILE_PAGE, "error", null, id));
  res.status(404).type("html").send(renderProfilePage(PROFILE_PAGE, "none", null, id));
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
