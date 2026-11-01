// @ts-check
// server.js: wristband profiles (app backend schema 2). GET /:wristbandId renders the
// attendee's public profile on the server from the festival project's public_profile()
// RPC; a prerendered page with the same path always wins. Also declares distPath, which
// core.mjs's static part serves. Assembly contract: core.mjs.
/** @import { AppBackendConfig, ProfileLookup, ProfilePage, ProfileState, PublicProfile, RateWindow } from "./types.js" */
import { __dirname, app, existsSync, path } from "./core.mjs";
import { escapeHtml } from "./forms.mjs";
import { APP_BACKEND } from "./app-backend-health.mjs";

// ---SERVER_PART:wristband-profile---
// Wristband profiles (app backend schema 2). The QR code printed on a festival
// wristband is a link to `/<wristband id>` on this host: a phone camera opens the
// attendee's public profile here, while the app's management scanner only reads the
// id out of the same text (src/lib/public/wristband-id.ts). The page is rendered on
// the server from the festival project's `public_profile()` RPC with the PUBLIC anon
// key — no client bundle, so it loads on the venue's weak wifi, and it never reveals
// more than the RPC returns (a public profile's name, photo, bio and links; nothing
// for private or unknown ids). PROFILE_PAGE is the site's look (name, colours, lang);
// it is `{}` unless the QR code wristbands plugin is on, which switches the route off.
/** @type {ProfilePage} */
const PROFILE_PAGE = /*SCAFFOLD:PROFILE_PAGE*/ {};

// ---WRISTBAND_PROFILE_START---
// Mirror of src/lib/public/wristband-id.ts (8 Crockford base32 characters, the last a
// check character): typed/scanned ids are canonicalised the same way the app does,
// and a slug whose check character does not match is left to the page routes.
const WRISTBAND_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const WRISTBAND_CHECK_WEIGHTS = [1, 3, 5, 7, 9, 11, 13];
/** @param {unknown} raw @returns {string} */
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
/** @param {AppBackendConfig} config @param {string} id @param {{ fetch: typeof fetch }} deps @returns {Promise<ProfileLookup>} */
async function lookupPublicProfile(config, id, deps) {
  const url = typeof config.url === "string" ? config.url : "";
  const anonKey = typeof config.anonKey === "string" ? config.anonKey : "";
  if (!url || !anonKey) return { status: "none" };
  /** @type {Record<string, string>} */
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
    /** @param {unknown} v @param {number} max @returns {string} */
    const text = function (v, max) { return typeof v === "string" ? v.slice(0, max) : ""; };
    /** @param {unknown} v @returns {string} */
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
/** @param {ProfilePage} page @param {ProfileState} state @param {PublicProfile | null} profile @param {string} id @returns {string} */
function renderProfilePage(page, state, profile, id) {
  const siteName = escapeHtml(page.siteName || "App");
  const lang = escapeHtml(page.lang || "en");
  const bg = escapeHtml(page.background || "#f5f1ee");
  const fg = escapeHtml(page.text || "#333333");
  const accent = escapeHtml(page.accent || "#1b62f3");
  const initial = profile && profile.name ? escapeHtml(Array.from(profile.name.trim())[0] || "").toUpperCase() : "";
  /** @type {string} */
  let body;
  if (state === "ok" && profile) {
    /** @type {string[]} */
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
/** @type {Map<string, RateWindow>} */
const profileHits = new Map();
/** @param {string | undefined} ip @returns {boolean} */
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
export const distPath = path.join(__dirname, "dist");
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


