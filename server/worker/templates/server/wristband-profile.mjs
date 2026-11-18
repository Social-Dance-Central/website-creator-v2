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
// PROFILE_PAGE is the site's look (name, logo, colours, lang, heading font, the teams'
// colours and artwork);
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
        linkImage: imgUrl(row.link_image),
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
// What may go into an <img src>: an https URL (escaped on output, so parentheses, quotes
// spaces and the like in a file name are fine there, unlike in CSS).
/** @param {unknown} v @returns {string} */
function imgUrl(v) {
  return typeof v === "string" && v.length <= 2048 && /^https:\/\/[^\t\n\r<>"]+$/.test(v.trim()) ? v.trim() : "";
}
/** @param {unknown} v @returns {string} */
function fontFamily(v) {
  return typeof v === "string" ? v.replace(/[^A-Za-z0-9 -]/g, "").replace(/\s+/g, " ").trim().slice(0, 60) : "";
}
// Artist-photo name matching, a mirror of src/lib/public/schedule.ts (artistByName): a name
// lower-cased with hyphens/dots/underscores/space runs reduced to one space, then matched when
// one name is the leading run of words of the other ("Aaron" ↔ "Aaron Bradley-Bevan").
/** @param {unknown} v @returns {string} */
function matchKey(v) {
  return String(v == null ? "" : v).toLowerCase().replace(/[\s._-]+/g, " ").trim();
}
/** @param {string} a @param {string} b @returns {boolean} */
function nameLeads(a, b) {
  return a !== "" && b !== "" && (a === b || a.indexOf(b + " ") === 0 || b.indexOf(a + " ") === 0);
}
const INSTAGRAM_ICON = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="5" ry="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="0.5" fill="currentColor"/></svg>';
// The profile page: the attendee's festival card in the app's look, full screen — their
// house's artwork behind everything, washed in the house colour (the site accent without
// a team), the site's logo on top, the emblem, the name in the site's heading font with
// the colour's neon, the house, Instagram — self-contained HTML with no scripts (only the
// logo, the team images, the photo and the font load). Every size follows the screen's
// height so the whole card fits one phone screen without scrolling (a long bio is cut at
// three lines). `state` is "ok" (profile), "none" (unknown or private) or "error".
/** @param {ProfilePage} page @param {ProfileState} state @param {PublicProfile | null} profile @param {string} id @returns {string} */
function renderProfilePage(page, state, profile, id) {
  const siteName = escapeHtml(page.siteName || "App");
  const lang = escapeHtml(page.lang || "en");
  const heading = fontFamily(page.fontHeading);
  const logo = imgUrl(page.logo);
  /** @param {string} cls */
  const logoImg = function (cls) { return '<img class="' + cls + '" src="' + escapeHtml(logo) + '" alt="' + siteName + '" />'; };
  const teamKey = profile && profile.team ? profile.team.trim().toLowerCase() : "";
  const team = teamKey && Array.isArray(page.teams)
    ? page.teams.find(function (t) { return [t.name, t.fullName].some(function (n) { return typeof n === "string" && n.trim().toLowerCase() === teamKey; }); }) || null
    : null;
  const color = escapeHtml((team && cssColor(team.color)) || cssColor(page.accent) || "#1b62f3");
  const art = team ? cssImage(team.background) : "";
  const emblem = team ? imgUrl(team.emblem) : "";
  const teamLabel = team ? team.fullName || team.name || "" : profile ? profile.team : "";
  const initial = profile && profile.name ? escapeHtml(Array.from(profile.name.trim())[0] || "").toUpperCase() : "";
  // The profile shows the first name only (the photo still matches on the full name).
  const firstName = profile && profile.name ? profile.name.trim().split(/\s+/)[0] || profile.name.trim() : "";
  /** @param {number} percent */
  const tint = function (percent) { return "color-mix(in srgb," + color + " " + percent + "%,transparent)"; };
  // A size between min and max px that follows the screen's height (dvh where supported).
  /** @param {string} prop @param {number} min @param {number} vh @param {number} max */
  const fit = function (prop, min, vh, max) {
    return prop + ":clamp(" + min + "px," + vh + "vh," + max + "px);" + prop + ":clamp(" + min + "px," + vh + "dvh," + max + "px)";
  };
  /** @type {string} */
  let body;
  if (state === "ok" && profile) {
    // The schedule/poster artist matched by name (keys = name + aliases), leniently
    // (src/lib/public/schedule.ts artistByName): a roster name that is the leading run of words of
    // the full profile name counts ("Aaron" matches "Aaron Bradley-Bevan"), spacing/hyphens ignored.
    // Its photo and its link card (editor Schedule → Artists) dress the profile.
    const nameKey = matchKey(profile.name);
    const artist = nameKey && Array.isArray(page.artists)
      ? page.artists.find(function (a) { return a && Array.isArray(a.keys) && a.keys.some(function (k) { return nameLeads(nameKey, matchKey(k)); }); }) || null
      : null;
    // The link card: the artist's own (Schedule → Artists) first, else the attendee's (schema 26);
    // shown only when both an image and a webpage are set — it stands in for the plain website link.
    const aImg = artist ? imgUrl(artist.linkImage) : "";
    const aUrl = artist ? imgUrl(artist.linkUrl) : "";
    const boxImage = aImg && aUrl ? aImg : profile.linkImage;
    const boxUrl = aImg && aUrl ? aUrl : profile.website;
    const box = boxImage && boxUrl
      ? '<a class="imgbox" rel="noopener nofollow" href="' + escapeHtml(boxUrl) + '">' +
        '<img src="' + escapeHtml(boxImage) + '" alt="' + escapeHtml(profile.name) + '" /></a>'
      : "";
    /** @type {string[]} */
    const links = [];
    if (profile.instagram) {
      links.push('<a class="link" rel="noopener" href="https://instagram.com/' + escapeHtml(profile.instagram) + '">' + INSTAGRAM_ICON + "@" + escapeHtml(profile.instagram) + "</a>");
    }
    if (profile.website && !box) {
      let label = profile.website;
      try { label = new URL(profile.website).hostname; } catch { /* keep the url */ }
      links.push('<a class="link" rel="noopener nofollow" href="' + escapeHtml(profile.website) + '">' + escapeHtml(label) + "</a>");
    }
    // The photo: the profile's own, else the matched artist's schedule/poster photo.
    const photo = profile.photoUrl || (artist ? imgUrl(artist.photo) : "");
    // The photo when there is one (the emblem pinned to it), else the emblem alone, else the initial.
    // The photo sits in a fixed circle; the image inside is zoomed (scale) so a full-body cutout
    // shows the face bigger without growing the circle.
    const portrait = photo
      ? '<div class="portrait"><span class="photo"><img src="' + escapeHtml(photo) + '" alt="" width="136" height="136" /></span>' +
        (emblem ? '<img class="badge" src="' + escapeHtml(emblem) + '" alt="" />' : "") + "</div>"
      : emblem
        ? '<img class="emblem" src="' + escapeHtml(emblem) + '" alt="" />'
        : '<div class="photo initial" aria-hidden="true">' + initial + "</div>";
    body =
      portrait +
      "<h1>" + escapeHtml(firstName) + "</h1>" +
      (teamLabel ? '<p class="team">' + escapeHtml(teamLabel) + "</p>" : "") +
      (profile.bio ? '<p class="bio">' + escapeHtml(profile.bio) + "</p>" : "") +
      (links.length ? '<p class="links">' + links.join(" ") + "</p>" : "") +
      box;
  } else if (state === "error") {
    body = (logo ? logoImg("logo hero") : "<h1>" + siteName + "</h1>") + '<p class="bio">This profile could not be loaded right now. Please try again in a moment.</p>';
  } else {
    body = (logo ? logoImg("logo hero") : "<h1>" + siteName + "</h1>") + '<p class="bio">This wristband has no public profile.</p>';
  }
  const title = state === "ok" && profile ? escapeHtml(firstName) + " · " + siteName : siteName;
  const fontLink = heading
    ? '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />\n<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=' + escapeHtml(heading.replace(/ /g, "+")) + ':wght@700;900&display=swap" />\n'
    : "";
  const headingFamily = heading ? "'" + escapeHtml(heading) + "'," : "";
  return "<!DOCTYPE html>\n<html lang=\"" + lang + "\">\n<head>\n<meta charset=\"utf-8\" />\n" +
    "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1, viewport-fit=cover\" />\n" +
    "<meta name=\"robots\" content=\"noindex\" />\n" +
    "<meta name=\"theme-color\" content=\"#0a0a0f\" />\n" +
    "<link rel=\"canonical\" href=\"/" + escapeHtml(id) + "\" />\n" +
    fontLink +
    "<title>" + title + "</title>\n" +
    "<style>" +
    "html{background:#0a0a0f;color:#fff;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;-webkit-text-size-adjust:100%}" +
    // The body is pinned to the visible screen (fixed, inset 0) rather than sized in vh: in the
    // installed app (standalone, translucent status bar) iOS reports 100vh/100dvh taller than
    // what is visible, which pushed the page past the screen. Anything taller scrolls inside.
    "body{margin:0;position:fixed;inset:0;overflow-y:auto;overscroll-behavior:contain;display:flex;flex-direction:column;box-sizing:border-box;text-align:center;" +
    "padding:max(16px,env(safe-area-inset-top)) 20px max(18px,env(safe-area-inset-bottom))}" +
    // The backdrop stays put behind the page (a fixed layer: iOS ignores background-attachment).
    ".backdrop{position:fixed;inset:0;z-index:-1;background:color-mix(in srgb," + color + " 22%,#0a0a0f)}" +
    ".art{position:absolute;inset:0;background-size:cover;background-position:center}" +
    ".shade{position:absolute;inset:0;background:radial-gradient(120% 70% at 50% 0%," + tint(55) + ",transparent 70%)," +
    "linear-gradient(to bottom,rgba(10,10,15,.25)," + tint(18) + " 40%,rgba(10,10,15,.92) 85%)}" +
    ".brand{font-family:" + headingFamily + "system-ui,sans-serif;font-size:14px;font-weight:700;letter-spacing:.24em;text-transform:uppercase;margin:0;opacity:.85}" +
    ".logo{display:block;margin:0 auto;width:auto;max-width:min(70%,280px);object-fit:contain;" + fit("height", 36, 7, 64) + ";filter:drop-shadow(0 2px 8px rgba(0,0,0,.5))}" +
    ".logo.hero{max-width:80%;" + fit("height", 72, 16, 140) + "}" +
    "main{flex:1;width:100%;max-width:440px;margin:0 auto;display:flex;flex-direction:column;align-items:center;justify-content:center;" + fit("gap", 6, 1.4, 14) + ";" + fit("padding-top", 8, 2, 24) + ";" + fit("padding-bottom", 8, 2, 24) + ";text-shadow:0 1px 3px rgba(0,0,0,.6)}" +
    ".emblem{max-width:80%;width:auto;" + fit("height", 64, 17, 150) + ";filter:drop-shadow(0 0 18px " + tint(70) + ") drop-shadow(0 6px 12px rgba(0,0,0,.5))}" +
    ".portrait{position:relative}" +
    // object-position:top keeps the face in frame when the photo is a full-body cutout (the
    // schedule/poster artist photos are): a centred circle crop would show the torso instead.
    ".photo{" + fit("width", 108, 19, 176) + ";" + fit("height", 108, 19, 176) + ";border-radius:50%;overflow:hidden;display:block;border:3px solid " + color + ";box-shadow:0 0 0 6px " + tint(25) + ",0 0 36px " + tint(60) + "}" +
    ".photo img{width:100%;height:100%;object-fit:cover;object-position:top center;transform:scale(1.32);transform-origin:top center;display:block}" +
    ".badge{position:absolute;right:-14px;bottom:-6px;width:auto;" + fit("height", 40, 6.5, 60) + ";filter:drop-shadow(0 2px 6px rgba(0,0,0,.6))}" +
    ".initial{display:flex;align-items:center;justify-content:center;box-sizing:border-box;background:" + color + ";font-family:" + headingFamily + "system-ui,sans-serif;" + fit("font-size", 36, 6.5, 58) + ";font-weight:900}" +
    "h1{font-family:" + headingFamily + "system-ui,sans-serif;font-size:clamp(24px,min(8.5vw,5.2vh),42px);font-size:clamp(24px,min(8.5vw,5.2dvh),42px);font-weight:900;line-height:1.1;letter-spacing:.06em;text-transform:uppercase;margin:4px 0 0;overflow-wrap:anywhere;" +
    "text-shadow:0 0 6px " + tint(70) + ",0 0 22px " + tint(45) + ",0 2px 4px rgba(0,0,0,.5)}" +
    ".team{font-family:" + headingFamily + "system-ui,sans-serif;font-size:14px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;margin:0;" +
    "padding:8px 18px;border-radius:999px;border:1.5px solid " + color + ";background:" + tint(30) + ";box-shadow:0 0 18px " + tint(45) + "}" +
    ".bio{font-size:16px;line-height:1.45;margin:2px 0 0;opacity:.92;white-space:pre-line;overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;line-clamp:3;overflow:hidden}" +
    ".links{display:flex;flex-wrap:wrap;gap:10px;justify-content:center;margin:2px 0 0}" +
    ".link{display:inline-flex;align-items:center;gap:8px;color:#fff;font-size:16px;font-weight:600;text-decoration:none;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.22);border-radius:999px;padding:9px 18px;-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px)}" +
    // The artist's link box (schema 26): a big, centred, tappable image that opens their
    // webpage — shown WHOLE (no crop) so a logo/branding at the edge of the image is visible.
    ".imgbox{display:block;width:100%;max-width:min(62%,250px);margin:8px auto 0;border-radius:16px;overflow:hidden;border:1px solid rgba(255,255,255,.22);background:rgba(255,255,255,.08);box-shadow:0 0 26px " + tint(40) + ",0 8px 20px rgba(0,0,0,.5)}" +
    ".imgbox img{display:block;width:100%;height:auto;object-fit:contain}" +
    ".app{display:block;width:100%;max-width:440px;margin:0 auto;box-sizing:border-box;background:linear-gradient(rgba(0,0,0,.18),rgba(0,0,0,.18))," + color + ";color:#fff;" +
    "font-family:" + headingFamily + "system-ui,sans-serif;font-size:16px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;text-decoration:none;text-shadow:0 1px 2px rgba(0,0,0,.5);" +
    "border-radius:999px;padding:14px 26px;box-shadow:0 0 28px " + tint(55) + "}" +
    "</style>\n</head>\n<body>\n" +
    '<div class="backdrop" aria-hidden="true">' + (art ? '<div class="art" style="background-image:url(\'' + escapeHtml(art) + '\')"></div>' : "") + '<div class="shade"></div></div>\n' +
    (state === "ok" ? (logo ? logoImg("logo") : '<p class="brand">' + siteName + "</p>") + "\n" : "") + "<main>\n" + body +
    '\n</main>\n<a class="app" href="/">Open ' + siteName + "</a>\n</body>\n</html>\n";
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


