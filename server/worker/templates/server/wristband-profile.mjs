// @ts-check
// server.js: wristband profiles (app backend schema 2). GET /:wristbandId renders the
// attendee's public profile on the server from the festival project's public_profile()
// RPC; a prerendered page with the same path always wins. Also declares distPath, which
// core.mjs's static part serves. Assembly contract: core.mjs.
/** @import { AppBackendConfig, ProfileLookup, ProfilePage, ProfileState, PublicProfile } from "./types.js" */
import { __dirname, app, clientIp, existsSync, makeWindowLimiter, path, readCapped } from "./core.mjs";
import { escapeHtml } from "./forms.mjs";
import { APP_BACKEND } from "./app-backend-health.mjs";

// ---SERVER_PART:wristband-profile---
// Wristband profiles (app backend schema 2). The QR code printed on a festival
// wristband is a link to `/<wristband id>` on this host: a phone camera opens the
// attendee's public profile here, while the app's management scanner only reads the
// id out of the same text (src/lib/public/wristband-id.ts). The page is rendered on
// the server from the festival project's `public_profile_card()` RPC (schema 16; else
// `public_profile()`) with the PUBLIC anon key — no client bundle, so it loads on the
// venue's weak wifi, and it never reveals more than the RPC returns (a public profile's
// name, team, photo, bio and links; nothing for private or unknown ids; never points).
// PROFILE_PAGE is the site's look (name, colours, lang, heading font, the teams' colours
// and artwork);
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
const PROFILE_LOOKUP_MAX_BYTES = 65536;
// One time-boxed RPC call with the public key; never follows redirects, never throws.
// Schema 16's public_profile_card() (one object, the team included) first; a project
// without it (404) is asked the schema-2 public_profile() (a list of rows) instead.
// Returns { status: "ok", profile } | { status: "none" } | { status: "error" }.
/** @param {AppBackendConfig} config @param {string} id @param {{ fetch: typeof fetch }} deps @returns {Promise<ProfileLookup>} */
async function lookupPublicProfile(config, id, deps) {
  const url = typeof config.url === "string" ? config.url : "";
  const anonKey = typeof config.anonKey === "string" ? config.anonKey : "";
  if (!url || !anonKey) return { status: "none" };
  /** @type {Record<string, string>} */
  const headers = { apikey: anonKey, "Content-Type": "application/json", Accept: "application/json" };
  if (anonKey.split(".").length === 3) headers.Authorization = "Bearer " + anonKey;
  /** @param {string} fn */
  const call = function (fn) {
    return deps.fetch(url + "/rest/v1/rpc/" + fn, {
      method: "POST", headers: headers, body: JSON.stringify({ p_wristband_id: id }),
      redirect: "manual", signal: AbortSignal.timeout(PROFILE_LOOKUP_TIMEOUT_MS),
    });
  };
  try {
    let res = await call("public_profile_card");
    let card = true;
    if (res.status === 404) {
      res = await call("public_profile");
      card = false;
    }
    if (res.status !== 200) return { status: "error", http: res.status };
    // Streamed under 64 KiB (readCapped, core.mjs): a bigger, empty or broken body is an
    // error; the card's JSON null means "no public profile".
    const raw = await readCapped(res, PROFILE_LOOKUP_MAX_BYTES);
    if (!raw) return { status: "error" };
    /** @type {unknown} */
    let answer;
    try { answer = JSON.parse(raw); } catch { return { status: "error" }; }
    /** @type {any} */
    const row = card ? answer : Array.isArray(answer) ? answer[0] : null;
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
        team: text(row.team, 80),
      },
    };
  } catch {
    return { status: "error" };
  }
}
// What may go into the page's CSS: a plain colour, an https image URL without quotes or
// parentheses, a font family of letters, digits, spaces and hyphens.
/** @param {unknown} v @returns {string} */
function cssColor(v) {
  return typeof v === "string" && /^(#[0-9a-fA-F]{3,8}|(hsl|rgb)a?\([0-9 .,%/-]+\))$/.test(v) ? v : "";
}
/** @param {unknown} v @returns {string} */
function cssImage(v) {
  return typeof v === "string" && v.length <= 2048 && /^https:\/\/[^\s'"()<>\\]+$/.test(v) ? v : "";
}
/** @param {unknown} v @returns {string} */
function fontFamily(v) {
  return typeof v === "string" ? v.replace(/[^A-Za-z0-9 -]/g, "").replace(/\s+/g, " ").trim().slice(0, 60) : "";
}
const INSTAGRAM_ICON = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="5" ry="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="0.5" fill="currentColor"/></svg>';
// The profile page: the attendee's festival card in the app's look — their team's artwork
// (darkened), emblem and colour, the name in the site's heading font, the team, Instagram —
// self-contained HTML with no scripts (only the team images, the photo and the font load).
// `state` is "ok" (profile), "none" (unknown or private) or "error" (no answer).
/** @param {ProfilePage} page @param {ProfileState} state @param {PublicProfile | null} profile @param {string} id @returns {string} */
function renderProfilePage(page, state, profile, id) {
  const siteName = escapeHtml(page.siteName || "App");
  const lang = escapeHtml(page.lang || "en");
  const bg = escapeHtml(page.background || "#f5f1ee");
  const fg = escapeHtml(page.text || "#333333");
  const accent = escapeHtml(page.accent || "#1b62f3");
  const heading = fontFamily(page.fontHeading);
  const teamKey = profile && profile.team ? profile.team.trim().toLowerCase() : "";
  const team = teamKey && Array.isArray(page.teams)
    ? page.teams.find(function (t) { return [t.name, t.fullName].some(function (n) { return typeof n === "string" && n.trim().toLowerCase() === teamKey; }); }) || null
    : null;
  const color = escapeHtml((team && cssColor(team.color)) || page.accent || "#1b62f3");
  const art = team ? cssImage(team.background) : "";
  const emblem = team ? cssImage(team.emblem) : "";
  const teamLabel = team ? team.fullName || team.name || "" : profile ? profile.team : "";
  const initial = profile && profile.name ? escapeHtml(Array.from(profile.name.trim())[0] || "").toUpperCase() : "";
  /** @type {string} */
  let body;
  if (state === "ok" && profile) {
    /** @type {string[]} */
    const links = [];
    if (profile.instagram) {
      links.push('<a class="link" rel="noopener" href="https://instagram.com/' + escapeHtml(profile.instagram) + '">' + INSTAGRAM_ICON + "@" + escapeHtml(profile.instagram) + "</a>");
    }
    if (profile.website) {
      let label = profile.website;
      try { label = new URL(profile.website).hostname; } catch { /* keep the url */ }
      links.push('<a class="link" rel="noopener nofollow" href="' + escapeHtml(profile.website) + '">' + escapeHtml(label) + "</a>");
    }
    body =
      '<div class="card">' +
      (art ? '<div class="art" style="background-image:url(\'' + escapeHtml(art) + '\')"></div>' : "") +
      '<div class="shade"></div><div class="content">' +
      (emblem
        ? '<img class="emblem" src="' + escapeHtml(emblem) + '" alt="" />'
        : profile.photoUrl
          ? '<img class="photo" src="' + escapeHtml(profile.photoUrl) + '" alt="" width="120" height="120" />'
          : '<div class="photo initial" aria-hidden="true">' + initial + "</div>") +
      '<h1>' + escapeHtml(profile.name) + "</h1>" +
      (teamLabel ? '<p class="team">' + escapeHtml(teamLabel) + "</p>" : "") +
      (profile.bio ? '<p class="bio">' + escapeHtml(profile.bio) + "</p>" : "") +
      (links.length ? '<p class="links">' + links.join(" ") + "</p>" : "") +
      "</div></div>";
  } else if (state === "error") {
    body = '<h1 class="plain">' + siteName + "</h1><p class=\"bio\">This profile could not be loaded right now. Please try again in a moment.</p>";
  } else {
    body = '<h1 class="plain">' + siteName + "</h1><p class=\"bio\">This wristband has no public profile.</p>";
  }
  const title = state === "ok" && profile ? escapeHtml(profile.name) + " · " + siteName : siteName;
  const fontLink = heading
    ? '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />\n<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=' + escapeHtml(heading.replace(/ /g, "+")) + ':wght@700;900&display=swap" />\n'
    : "";
  const headingFamily = heading ? "'" + escapeHtml(heading) + "'," : "";
  return "<!DOCTYPE html>\n<html lang=\"" + lang + "\">\n<head>\n<meta charset=\"utf-8\" />\n" +
    "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\" />\n" +
    "<meta name=\"robots\" content=\"noindex\" />\n" +
    "<meta name=\"theme-color\" content=\"" + bg + "\" />\n" +
    "<link rel=\"canonical\" href=\"/" + escapeHtml(id) + "\" />\n" +
    fontLink +
    "<title>" + title + "</title>\n" +
    "<style>" +
    "html{background:" + bg + ";color:" + fg + ";font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;-webkit-text-size-adjust:100%}" +
    "body{margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:28px 18px;box-sizing:border-box;text-align:center}" +
    "main{max-width:420px;width:100%}" +
    ".card{position:relative;overflow:hidden;border-radius:28px;border:2px solid " + color + ";box-shadow:0 0 28px color-mix(in srgb," + color + " 40%,transparent);background:" + bg + ";color:#fff}" +
    ".art{position:absolute;inset:0;background-size:cover;background-position:center}" +
    ".shade{position:absolute;inset:0;background:linear-gradient(to bottom,rgba(0,0,0,.2),rgba(0,0,0,.55) 45%,rgba(0,0,0,.85))}" +
    ".content{position:relative;min-height:340px;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:10px;padding:36px 22px 30px;text-shadow:0 1px 3px rgba(0,0,0,.7)}" +
    ".emblem{height:96px;width:auto;margin-bottom:6px}" +
    ".photo{width:120px;height:120px;border-radius:50%;object-fit:cover;display:block;border:3px solid " + color + "}" +
    ".initial{background:" + color + ";color:#fff;font-size:52px;font-weight:700;line-height:120px}" +
    "h1{font-family:" + headingFamily + "system-ui,sans-serif;font-size:34px;font-weight:900;line-height:1.15;margin:0;overflow-wrap:anywhere}" +
    "h1.plain{color:" + fg + ";text-shadow:none;margin-bottom:12px}" +
    ".team{font-family:" + headingFamily + "system-ui,sans-serif;color:" + color + ";font-size:17px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;margin:0}" +
    ".bio{font-size:17px;line-height:1.5;margin:4px 0 0;opacity:.9;white-space:pre-line;overflow-wrap:anywhere}" +
    ".links{display:flex;flex-wrap:wrap;gap:10px;justify-content:center;margin:8px 0 0}" +
    ".link{display:inline-flex;align-items:center;gap:8px;color:#fff;font-size:17px;font-weight:600;text-decoration:none;background:rgba(0,0,0,.45);border-radius:999px;padding:9px 18px}" +
    ".app{display:inline-block;margin-top:24px;background:" + accent + ";color:#fff;font-weight:600;text-decoration:none;border-radius:999px;padding:14px 26px}" +
    ".site{margin-top:22px;font-size:15px;opacity:.6}" +
    "</style>\n</head>\n<body>\n<main>\n" + body +
    '\n<a class="app" href="/">Open ' + siteName + "</a>\n" +
    '<p class="site">' + siteName + "</p>\n</main>\n</body>\n</html>\n";
}
// ---WRISTBAND_PROFILE_END---

// Per-IP window so the public lookup cannot be used to enumerate ids through this
// server (the ids are random too). Pages always win over ids: a prerendered route with
// the same path (dist/<slug>/index.html) is left to the static handlers below.
const profileLimited = makeWindowLimiter({ windowMs: 10 * 60 * 1000, max: 120, maxKeys: 10000 });
export const distPath = path.join(__dirname, "dist");
app.get("/:wristbandId", async function (req, res, next) {
  if (!APP_BACKEND.url || !APP_BACKEND.anonKey || !PROFILE_PAGE.siteName) return next();
  const id = normalizeWristbandId(req.params.wristbandId);
  if (!id) return next();
  const slug = String(req.params.wristbandId).replace(/^\/+|\/+$/g, "");
  if (slug && !slug.includes("..") && existsSync(path.join(distPath, slug, "index.html"))) return next();
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("X-Robots-Tag", "noindex");
  if (profileLimited(clientIp(req))) return res.status(429).type("text/plain").send("Too many requests");
  const result = await lookupPublicProfile(APP_BACKEND, id, { fetch: fetch });
  if (result.status === "ok") return res.type("html").send(renderProfilePage(PROFILE_PAGE, "ok", result.profile, id));
  if (result.status === "error") return res.status(503).type("html").send(renderProfilePage(PROFILE_PAGE, "error", null, id));
  res.status(404).type("html").send(renderProfilePage(PROFILE_PAGE, "none", null, id));
});


