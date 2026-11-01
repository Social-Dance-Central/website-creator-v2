// @ts-check
// server.js: the festival app backend's public settings (APP_BACKEND, shared with the push
// and wristband-profile parts) and GET /api/v1/app-backend/health, the editor's
// "Check setup" checklist. Assembly contract: core.mjs.
/** @import { AppBackendConfig, Env, HealthCallResult, HealthDeps, HealthItem, HealthResult, HealthStatus, RateWindow } from "./types.js" */
import { app, createECDH } from "./core.mjs";

// ---SERVER_PART:app-backend-health---
// Festival app backend (Admin → App backend in the editor): the festival's OWN Supabase
// project. Its public half (project URL, anon key, VAPID public key) is baked in at export;
// its secrets live only in this service's Railway variables:
//   APP_SUPABASE_SERVICE_KEY  the project's service_role / secret key   (secret)
//   VAPID_PRIVATE_KEY         push signing key generated in the editor (secret)
//   VAPID_SUBJECT             optional "mailto:…" / "https://…" contact  (not secret)
// Read with bracket notation: Railpack treats dot-notation process.env reads as required
// build-time secrets. Nothing here ever calls the editor.
/** @type {AppBackendConfig} */
export const APP_BACKEND = /*SCAFFOLD:APP_BACKEND*/ {};

// ---APP_BACKEND_HEALTH_START---
// GET /api/v1/app-backend/health — the editor's "Check setup" checklist, run from this
// server against the festival project. Never returns a secret or a response body from
// Supabase; only ok/fail codes. Self-contained (deps injected) so the scaffold tests can
// run it with a mocked fetch.
/** @param {AppBackendConfig} config @param {Env} env @param {HealthDeps} deps @returns {Promise<HealthResult>} */
async function appBackendHealth(config, env, deps) {
  const HOSTED = /^https:\/\/[a-z0-9]{20}\.supabase\.co$/;
  const LOCAL = /^http:\/\/(127\.0\.0\.1|localhost):54321$/;
  const TIMEOUT_MS = 5000;
  /** @type {HealthItem[]} */
  const items = [];
  /** @param {string} id @param {HealthStatus} status @param {string} code @param {string} message @param {string} [detail] */
  const add = function (id, status, code, message, detail) {
    /** @type {HealthItem} */
    const item = { id: id, status: status, code: code, message: message };
    if (detail !== undefined) item.detail = detail;
    items.push(item);
  };
  /** @param {string} key @returns {Record<string, string>} */
  const keyHeaders = function (key) {
    /** @type {Record<string, string>} */
    const headers = { apikey: key, Accept: "application/json" };
    if (key.split(".").length === 3) headers.Authorization = "Bearer " + key;
    return headers;
  };
  /** @param {string} key @returns {string | null} */
  const jwtRole = function (key) {
    try { return JSON.parse(Buffer.from(key.split(".")[1] || "", "base64url").toString("utf8")).role || null; } catch { return null; }
  };
  // One time-boxed call; redirects are never followed and parsed bodies are truncated at 256 KB.
  /** @param {string} url @param {RequestInit} init @returns {Promise<HealthCallResult>} */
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
  /** @param {string} id @param {HealthCallResult} r @param {string} what */
  const httpFail = function (id, r, what) {
    // @ts-expect-error status 0 always carries `error` (call() sets it whenever fetch throws)
    if (r.status === 0) return add(id, "fail", r.error, what + (r.error === "timeout" ? ": the project did not answer in time." : ": the project could not be reached."));
    if (r.status >= 300 && r.status < 400) return add(id, "fail", "redirect", what + ": the project answered with a redirect.", "HTTP " + r.status);
    if (r.status === 401 || r.status === 403) return add(id, "fail", "rejected", what + ": the project rejected the key.", "HTTP " + r.status);
    return add(id, "fail", "http_error", what + ": unexpected answer from the project.", "HTTP " + r.status);
  };
  /** @param {string} id @param {string} message */
  const skip = function (id, message) { add(id, "skip", "skipped", message); };
  /** @type {HealthResult} */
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
    ["service_key", "anon_key", "anonymous_sign_ins", "email_sign_in", "email_confirm", "schema", "rls", "push_keys"].forEach(function (id) { skip(id, "Needs the app backend settings."); });
    return result;
  }
  result.configured = true;
  add("config", "ok", "ok", "The app backend is set for this site.", url);

  const serviceKey = String(env["APP_SUPABASE_SERVICE_KEY"] || "").trim();
  const serviceIsPublic = serviceKey.indexOf("sb_publishable_") === 0 || jwtRole(serviceKey) === "anon";
  /** @type {[HealthCallResult, HealthCallResult]} */
  // @ts-expect-error `users` is null only without a usable service key, which the service_key checks below handle before reading it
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
    // "Confirm email" off (mailer_autoconfirm): a sign-up, or an attendee adding an email, is
    // confirmed without proving the mailbox, so a stranger could register an organizer's address.
    if (settings.json.mailer_autoconfirm === false) add("email_confirm", "ok", "ok", "Confirm email is on (a new address must be confirmed by email).");
    else if (settings.json.mailer_autoconfirm === true) add("email_confirm", "fail", "autoconfirm", "Confirm email is off, so anyone can register an organizer's email address. Turn on Confirm email in Supabase → Authentication → Sign In / Providers → Email.");
    else add("email_confirm", "fail", "unknown", "Could not confirm that Confirm email is on. Check Supabase → Authentication → Sign In / Providers → Email.");
  } else {
    httpFail("anon_key", settings, "Public key");
    skip("anonymous_sign_ins", "Needs a valid public key.");
    skip("email_sign_in", "Needs a valid public key.");
    skip("email_confirm", "Needs a valid public key.");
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
    // @ts-expect-error a configured backend (url + anon key, checked above) always carries expectedSchemaVersion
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
/** @type {Map<string, RateWindow>} */
const healthHits = new Map();
/** @type {{ at: number, body: HealthResult | null, pending: Promise<void> | null }} */
let appBackendHealthMemo = { at: 0, body: null, pending: null };
/** @param {string | undefined} ip @returns {boolean} */
export function healthRateLimited(ip) {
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

