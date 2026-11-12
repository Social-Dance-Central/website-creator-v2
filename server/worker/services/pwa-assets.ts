/**
 * @file server/worker/services/pwa-assets.ts
 * @description App-mode export: makes the generated site installable on phones.
 * Only runs when `pageData.app_mode === true`; websites get nothing.
 *
 * Emits (all under the export's `public/`, served from the site root):
 *  - `manifest.webmanifest` — name / short_name / colours / icons (Settings → App install)
 *  - `sw.js` — a small offline service worker: network-first pages (cached copy after
 *    a few seconds on a weak connection, or offline; keyed by path without the query, the
 *    SW_MAX_CACHED_PAGES most recent plus the home page; never an attendee's `/<wristband id>`
 *    profile or a `no-store`/`private` response), cache-first same-origin static
 *    assets; versioned per export so a new deploy replaces the old cache. The staff app
 *    (/manage) uses its cached copy only while it is the build `version.json` names (or
 *    offline): after a new publish it waits for the new page however long it takes
 *  - `version.json` — `{ build }`, the same id index.html bakes in; the app re-checks
 *    it whenever it comes back to the foreground and reloads onto a newer publish
 *  - `app-icons/*.png` — 192, 512, maskable 512 (opaque artwork full-bleed; a transparent
 *    logo inside the 80% safe zone on the background colour), resized with sharp from the app
 *    icon (falls back to the logo)
 *  - `apple-touch-icon.png` + `apple-touch-icon-precomposed.png` — the 180px iOS icon at the
 *    site root, the conventional names iOS also asks for. Without them iOS 26's Add to Home
 *    Screen showed a letter tile instead of the icon.
 *  - with the QR code wristbands plugin ready, the staff app: the organizer screen (/manage)
 *    installs as its own app — `manage.webmanifest` (its own id, start_url and scope /manage,
 *    named by the app identity's `manageName`) and `manage-icons/*.png`, the Social Dance
 *    Central symbol on a dark tile so staff never confuse it with the attendee app.
 *    prerender.mjs points dist/manage/index.html at them.
 * The matching <head> tags + SW registration are emitted by generateIndexHtml.
 * Never fatal: an unusable icon only drops the icon files (with a warning).
 */

import sharp from "sharp";
import type { InMemoryFile } from "../../shared/types.js";
import { getLogger } from "../../shared/logger.js";
import { resolveImageRefBytes, type ImageRefContext } from "./favicon-asset.js";
import { DEFAULT_APP_BACKGROUND_COLOR, resolveAppIdentity } from "../../shared/app-identity.js";
import { UUID_RE } from "../../shared/uuid.js";
import { pushKindPrefixes } from "../../shared/announcement-kinds.js";
import { SW_NOTIFICATION_CLICK, SW_PUSH_RECEIVED, SW_PUSH_SUBSCRIPTION_CHANGED } from "../../shared/sw-messages.js";

export const PWA_ICON_PATHS = {
  icon192: "/app-icons/icon-192.png",
  icon512: "/app-icons/icon-512.png",
  maskable512: "/app-icons/icon-maskable-512.png",
  appleTouch: "/apple-touch-icon.png",
  appleTouchPrecomposed: "/apple-touch-icon-precomposed.png",
} as const;

/** The staff app (the organizer screen, /manage): its manifest and icons. */
export const MANAGE_APP_PATHS = {
  manifest: "/manage.webmanifest",
  icon192: "/manage-icons/icon-192.png",
  icon512: "/manage-icons/icon-512.png",
  maskable512: "/manage-icons/icon-maskable-512.png",
  appleTouch: "/manage-icons/apple-touch-icon.png",
} as const;

/** The staff app icon's artwork (repo public/, read at export) and its dark tile. */
const MANAGE_ICON_SOURCE = "/branding/sdc-favicon.png";
export const MANAGE_ICON_BACKGROUND = "#0b0f1e";

export interface PwaConfig {
  name: string;
  shortName: string;
  themeColor: string;
  /** Page background: the icons' fill (maskable safe zone, flattened iOS icon). */
  backgroundColor: string;
  /** Manifest `background_color` — the launch (splash) screen; defaults to the page background. */
  splashColor: string;
  iconRef?: string;
}

/** The installed app's identity for the manifest and icons, from the one app identity rule (server/shared/app-identity.ts). */
export function resolvePwaConfig(pageData: Record<string, unknown>): PwaConfig {
  const { name, shortName, themeColor, backgroundColor, splashColor, iconRef } = resolveAppIdentity(pageData);
  return { name, shortName, themeColor, backgroundColor, splashColor, iconRef };
}

export function buildManifest(config: PwaConfig, withIcons: boolean): string {
  const icons = withIcons
    ? [
        { src: PWA_ICON_PATHS.icon192, sizes: "192x192", type: "image/png", purpose: "any" },
        { src: PWA_ICON_PATHS.icon512, sizes: "512x512", type: "image/png", purpose: "any" },
        { src: PWA_ICON_PATHS.maskable512, sizes: "512x512", type: "image/png", purpose: "maskable" },
      ]
    : [];
  return JSON.stringify(
    {
      id: "/",
      name: config.name,
      short_name: config.shortName,
      start_url: "/",
      scope: "/",
      display: "standalone",
      orientation: "portrait",
      background_color: config.splashColor,
      theme_color: config.themeColor,
      icons,
    },
    null,
    2,
  );
}

/** The staff app's manifest: the organizer screen as its own installed app (a different id from the attendee app's "/"). */
export function buildManageManifest(config: PwaConfig, name: string): string {
  return JSON.stringify(
    {
      id: "/manage",
      name,
      short_name: name,
      start_url: "/manage",
      scope: "/manage",
      display: "standalone",
      orientation: "portrait",
      background_color: MANAGE_ICON_BACKGROUND,
      theme_color: config.themeColor,
      icons: [
        { src: MANAGE_APP_PATHS.icon192, sizes: "192x192", type: "image/png", purpose: "any" },
        { src: MANAGE_APP_PATHS.icon512, sizes: "512x512", type: "image/png", purpose: "any" },
        { src: MANAGE_APP_PATHS.maskable512, sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
    },
    null,
    2,
  );
}

/** How many pages (besides the home page) the service worker keeps for offline use. */
export const SW_MAX_CACHED_PAGES = 30;

/** Notifications plugin: what the service worker shows for a push message. */
export interface ServiceWorkerPushOptions {
  /** Default notification title (the app name). */
  appName: string;
  /** Notification icon path (the 192px app icon), when the export has one. */
  icon?: string;
  /**
   * Title prefix per announcement type (schema 10) in the site's default language
   * (`pushKindPrefixes`, @shared/announcement-kinds): "Urgent: Room 2 is closed". Every
   * type but info; a push without a (known) type keeps its title. A house announcement
   * (schema 25) carries its house's name, which is the prefix instead.
   */
  kindPrefixes?: Partial<Record<string, string>>;
  /**
   * The site's VAPID public key (base64url, already validated by isVapidPublicKey): the
   * worker re-subscribes with it when the browser replaces the subscription
   * (`pushsubscriptionchange`).
   */
  publicKey?: string;
}

/** The offline service worker. `version` busts the cache on every export. */
export function buildServiceWorker(version: string, push?: ServiceWorkerPushOptions): string {
  return `/* App-mode offline service worker — generated by the SDC editor export. */
const CACHE = "app-${version}";
// Pages live in their own cache, keyed by path only and bounded to the MAX_PAGES most
// recently loaded (the home page "/" is always kept: it is the offline fallback).
const PAGES = CACHE + "-pages";
const MAX_PAGES = ${String(SW_MAX_CACHED_PAGES)};
const STATIC = /\\.(?:js|css|png|jpe?g|webp|avif|gif|svg|ico|woff2?)$/;
const NAV_TIMEOUT = 4000;

// On the staff app's own address "/" redirects to /manage: a redirected response can't
// answer a navigation, so it is not kept (/manage is kept once it has been opened).
self.addEventListener("install", (event) => {
  event.waitUntil(
    fetch("/")
      .then((response) => (response.ok && !response.redirected ? caches.open(PAGES).then((cache) => cache.put("/", response)) : undefined))
      .catch(() => undefined),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE && key !== PAGES).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

function store(request, response) {
  if (response && response.ok) {
    const copy = response.clone();
    caches.open(CACHE).then((cache) => cache.put(request, copy));
  }
  return response;
}

// A response the server allows to be kept: ok, and not marked no-store / private.
function keepable(response) {
  if (!response || !response.ok) return false;
  const control = response.headers && typeof response.headers.get === "function" ? response.headers.get("Cache-Control") || "" : "";
  return !/no-store|private/i.test(control);
}

// Store a page under its path (a query string such as a notification's ?nid= never makes
// a new entry), then drop the oldest pages beyond MAX_PAGES.
function storePage(path, response) {
  if (keepable(response)) {
    const copy = response.clone();
    caches.open(PAGES)
      .then((cache) => cache.put(path, copy)
        .then(() => cache.keys())
        .then((keys) => {
          const pages = keys.filter((key) => new URL(key.url).pathname !== "/");
          return Promise.all(pages.slice(0, Math.max(0, pages.length - MAX_PAGES)).map((key) => cache.delete(key)));
        }))
      .catch(() => undefined);
  }
  return response;
}

// /<wristband id>: an attendee's server-rendered profile (wristband-profile.mjs). It can be
// made private or edited at any time, so it is never cached. Same canonical form as the
// server route: 8 Crockford base32 characters, the last a check character.
const WRISTBAND_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
function isProfilePath(pathname) {
  let slug = "";
  try { slug = decodeURIComponent(pathname.replace(/^\\/+|\\/+$/g, "")); } catch (e) { return false; }
  const id = slug.trim().replace(/[\\s-]+/g, "").toUpperCase().replace(/[IL]/g, "1").replace(/O/g, "0");
  if (!/^[0-9A-HJKMNP-TV-Z]{8}$/.test(id)) return false;
  let sum = 0;
  for (let i = 0; i < 7; i += 1) sum += WRISTBAND_ALPHABET.indexOf(id[i]) * (2 * i + 1);
  return WRISTBAND_ALPHABET[sum % 32] === id[7];
}

// The staff app (/manage) is kept open at the door for hours: its cached copy stands in
// only for the build the server has now. After a new publish the old copy's scripts are
// gone from the cache, so the new page is waited for, however slow the network.
function isStaffPath(pathname) {
  return pathname === "/manage" || pathname.startsWith("/manage/");
}
// The build the server has now, or null when it can't be told (offline).
function latestBuild() {
  return fetch("/version.json", { cache: "no-store" })
    .then((response) => (response.ok ? response.json() : null))
    .then((v) => (v && typeof v.build === "string" ? v.build : null))
    .catch(() => null);
}
const PAGE_BUILD = /__SDC_APP__ = \\{"build":"([^"]+)"/;
// The cached page if it is that build (or the build can't be told), else nothing: keep waiting.
function sameBuild(hit, latest) {
  return Promise.all([hit.clone().text().catch(() => ""), latest]).then(([html, build]) => {
    const page = PAGE_BUILD.exec(html);
    return !build || (page && page[1] === build) ? hit : undefined;
  });
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // Home-screen icons go straight to the network: the phone fetches them when the app is
  // added, and a cached or failed copy there leaves iOS with a letter tile.
  if (url.pathname.startsWith("/app-icons/") || url.pathname.startsWith("/manage-icons/") || url.pathname.startsWith("/apple-touch-icon")) return;

  // Pages: network first (fresh content). On a weak connection the cached copy (or the
  // home screen) answers after NAV_TIMEOUT instead of a long blank wait, and offline it
  // answers at once; the network response still refreshes the cache in the background.
  // Attendee profiles are never kept (and never answered from the cache). The staff app
  // waits instead when its cached copy is an older build (isStaffPath).
  if (request.mode === "navigate") {
    const keep = !isProfilePath(url.pathname);
    const network = fetch(request).then((response) => (keep ? storePage(url.pathname, response) : response));
    const cached = () => (keep ? caches.match(url.pathname) : Promise.resolve(undefined)).then((hit) => hit || caches.match("/"));
    const latest = keep && isStaffPath(url.pathname) ? latestBuild() : null;
    const slowCopy = () => cached().then((hit) => (hit && latest ? sameBuild(hit, latest) : hit));
    event.waitUntil(network.catch(() => undefined));
    event.respondWith(
      new Promise((resolve) => {
        let done = false;
        const answer = (response) => { if (response && !done) { done = true; resolve(response); } };
        const timer = setTimeout(() => { slowCopy().then(answer); }, NAV_TIMEOUT);
        network.then(
          (response) => { clearTimeout(timer); answer(response); },
          () => { clearTimeout(timer); cached().then((hit) => { answer(hit || Response.error()); }); },
        );
      }),
    );
    return;
  }

  // Same-origin static assets: cache first.
  if (url.pathname.startsWith("/assets/") || STATIC.test(url.pathname)) {
    event.respondWith(
      caches.match(request).then((hit) => hit || fetch(request).then((response) => store(request, response))),
    );
  }
});
${push ? buildPushHandlers(push) : ""}`;
}

/**
 * Push handlers (Notifications plugin): a push message from the app's own server
 * (server.js, Web Push with the site's VAPID keys) becomes an OS notification, and
 * every open window is told about it so the app can show its in-app popup when the
 * attendee is looking at it. Tapping the notification goes to its link, as the
 * editor's composer promises ("a page of the app (/schedule) or an https link"):
 *  - an https link outside the app (written `https://…`, no credentials) opens in the
 *    browser (`clients.openWindow`);
 *  - a page of the app: an open window is focused and told the page, the announcement id,
 *    title and body (NotificationPopup navigates in place and shows the announcement);
 *    with no window open the app opens on that page with only the announcement's id in
 *    the URL (`?nid=<uuid>`), and NotificationPopup loads that PUBLISHED announcement from
 *    the festival project, so a crafted link can never show attacker text as an official
 *    announcement;
 *  - anything else (`javascript:`, `data:`, `http:`, `//other`, `/\other`) opens "/".
 */
function buildPushHandlers(push: ServiceWorkerPushOptions): string {
  const defaults = JSON.stringify({ title: push.appName, icon: push.icon ?? null, kinds: push.kindPrefixes ?? {}, key: push.publicKey ?? "" });
  return `
// Notifications plugin: Web Push from the app's own server.
const PUSH_DEFAULTS = ${defaults};

function readPush(event) {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) { data = { body: event.data ? event.data.text() : "" }; }
  const text = (v) => (typeof v === "string" ? v : "");
  const kind = text(data.kind);
  const message = {
    id: text(data.id),
    // Announcement type (schema 10): only a known one is kept, so it can only ever pick a baked prefix.
    kind: Object.prototype.hasOwnProperty.call(PUSH_DEFAULTS.kinds, kind) ? kind : "",
    title: text(data.title) || PUSH_DEFAULTS.title,
    body: text(data.body),
    url: tapTarget(text(data.url)),
  };
  // A house announcement (schema 25): the house's name (the title prefix) and colour (the open app paints its label).
  const team = message.kind === "team" ? text(data.team).trim().slice(0, 80) : "";
  if (team) { message.team = team; message.color = text(data.color).slice(0, 80); }
  return message;
}

// What the open app is told about a message: its house only for a house announcement.
function house(message) {
  return message.team ? { team: message.team, color: message.color || "" } : {};
}

// The notification's title: a schedule change or an urgent announcement is named first
// ("Urgent: Room 2 is closed"), a house announcement by its house ("Casa Fuego: Meet at the
// bar"). A title prefix is the one mark every platform shows: iOS ignores icon and badge,
// Android draws the badge as a monochrome mask, and none paints a title in colour.
function shownTitle(message) {
  const prefix = message.team || (message.kind ? PUSH_DEFAULTS.kinds[message.kind] : "");
  return prefix ? prefix + ": " + message.title : message.title;
}

// Where a tap goes: a path of this app (same origin), an https page elsewhere (written
// "https://…", no user:password@), or "/" for anything else (javascript:, data:, http:,
// "//host", "/\\\\host" and other ways of leaving the app disguised as a path).
function tapTarget(url) {
  if (!url) return "/";
  try {
    const u = new URL(url, self.location.origin);
    if (u.origin === self.location.origin) return u.pathname + u.search + u.hash;
    if (/^https:\\/\\//i.test(url) && u.protocol === "https:" && !u.username && !u.password) return u.href;
  } catch (e) {
    /* not a URL */
  }
  return "/";
}

const ANNOUNCEMENT_ID = /${UUID_RE.source}/i;

self.addEventListener("push", (event) => {
  const message = readPush(event);
  const options = { body: message.body, data: message, tag: message.id || undefined, renotify: !!message.id };
  if (PUSH_DEFAULTS.icon) { options.icon = PUSH_DEFAULTS.icon; options.badge = PUSH_DEFAULTS.icon; }
  // An urgent announcement stays on screen until it is dismissed where the platform allows it (Android, desktop).
  if (message.kind === "urgent") options.requireInteraction = true;
  event.waitUntil(Promise.all([
    self.registration.showNotification(shownTitle(message), options),
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      windows.forEach((w) => { w.postMessage(Object.assign({ type: ${JSON.stringify(SW_PUSH_RECEIVED)}, id: message.id, kind: message.kind, title: message.title, body: message.body, url: message.url }, house(message))); });
    }),
  ]));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const message = event.notification.data || {};
  // Re-checked here too: a notification shown by an older worker skipped tapTarget.
  const target = tapTarget(message.url || "/");
  // An https page outside the app (a ticket shop, a map): the browser opens it.
  if (target.charAt(0) !== "/") {
    event.waitUntil(self.clients.openWindow(target));
    return;
  }
  const id = ANNOUNCEMENT_ID.test(message.id || "") ? message.id : "";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      const open = windows.find((w) => "focus" in w);
      if (open) {
        // The open app moves to the page in place and, for an announcement, shows it (NotificationPopup).
        open.postMessage(Object.assign({ type: ${JSON.stringify(SW_NOTIFICATION_CLICK)}, id: id, kind: message.kind || "", title: message.title || "", body: message.body || "", url: target }, house(message)));
        return open.focus();
      }
      const href = new URL(target, self.location.origin);
      // Only the id travels in the URL; the app loads the published announcement itself.
      if (id) href.searchParams.set("nid", id);
      return self.clients.openWindow(href.href);
    }),
  );
});

// base64url → bytes (the baked VAPID public key). A hand mirror of applicationServerKey() +
// isVapidPublicKey() (attendee-api.ts / @shared/app-backend: a 65-byte P-256 point) because the
// worker cannot import them; sw-messages.parity.test.ts runs both over the same keys.
function keyBytes(text) {
  try {
    const base64 = text.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (text.length % 4)) % 4);
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes.length === 65 ? bytes : null;
  } catch (e) {
    return null;
  }
}

// The browser replaced or dropped this app's push subscription (an expired or rotated
// endpoint). The worker has no attendee session (it lives in the page's storage), so it
// only re-subscribes with the site's CURRENT push key and tells every open window to
// register the new subscription now (PUSH_SUBSCRIPTION_CHANGED, use-push-notifications);
// with no window open the app registers it on its next start, as it does on every start.
// The old endpoint is refused by its push service and dropped by the app server.
self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil((async () => {
    try {
      const current = await self.registration.pushManager.getSubscription();
      if (!current) {
        const old = event.oldSubscription;
        const key = keyBytes(PUSH_DEFAULTS.key) || (old && old.options ? old.options.applicationServerKey : null);
        if (key) await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      }
    } catch (e) {
      /* permission revoked or the push service refused: the next app start sees it */
    }
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    windows.forEach((w) => { w.postMessage({ type: ${JSON.stringify(SW_PUSH_SUBSCRIPTION_CHANGED)} }); });
  })());
});
`;
}

/**
 * The icons' fill: the app identity's colour when sharp can parse it (hex, rgb()/hsl()
 * including the converted legacy triplet, named colours) AND it is fully opaque (a value with
 * alpha, e.g. an 8-digit hex, would make the icon background transparent); otherwise
 * DEFAULT_APP_BACKGROUND_COLOR ("page background or #ffffff", app-identity.ts), never black.
 */
async function iconBackground(color: string): Promise<string> {
  try {
    const { data } = await sharp({ create: { width: 1, height: 1, channels: 4, background: color } })
      .raw()
      .toBuffer({ resolveWithObject: true });
    return data[3] === 255 ? color : DEFAULT_APP_BACKGROUND_COLOR;
  } catch {
    return DEFAULT_APP_BACKGROUND_COLOR;
  }
}

/**
 * Largest owner image the icon builder decodes (40 MP, e.g. 8000 × 5000). sharp's default
 * (~268 MP) lets a few-MB decompression-bomb PNG cost GB-scale decodes in a worker that
 * already runs close to its memory limit. A larger image is refused before
 * any pixel is decoded, and the export ships without home-screen icons (with a warning).
 */
export const PWA_ICON_MAX_INPUT_PIXELS = 40_000_000;

/** SHORT side of the working copy every icon is cut from: twice the largest icon (512). */
const PWA_ICON_MASTER_SIZE = 1024;
/** Longest side of the working copy: keeps a wide wordmark (up to 8:1) at 512 px or more tall. */
const PWA_ICON_MASTER_MAX_LONG_SIDE = 4096;

/**
 * The working copy's size for a `width` × `height` image: the SHORT side brought down to
 * {@link PWA_ICON_MASTER_SIZE} (never enlarged), so the square icons, which are cut from the
 * centre (`cover`), are never upscaled from a wide logo (with `fit: "inside"` a
 * 4000 × 1000 logo became 1024 × 256 and its 512 px icon a 2× upscale). The long side is
 * capped at {@link PWA_ICON_MASTER_MAX_LONG_SIDE} so an extreme banner stays a small copy.
 * @internal exported for pwa-icon-decode.test.ts.
 */
export function iconMasterSize(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(
    1,
    PWA_ICON_MASTER_SIZE / Math.min(width, height),
    PWA_ICON_MASTER_MAX_LONG_SIDE / Math.max(width, height),
  );
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

async function buildIcons(bytes: Buffer, config: PwaConfig): Promise<InMemoryFile[]> {
  const background = await iconBackground(config.backgroundColor);
  // Decode the owner's image ONCE, into a bounded lossless working copy (aspect kept,
  // never enlarged, see iconMasterSize); every icon below is cut from that small copy
  // instead of decoding the original again. metadata() reads the header only.
  const original = sharp(bytes, { limitInputPixels: PWA_ICON_MAX_INPUT_PIXELS });
  const { width, height } = await original.metadata();
  if (!width || !height) throw new Error("Icon image has no dimensions");
  const master = await original
    .resize({ ...iconMasterSize(width, height), fit: "fill" })
    .png()
    .toBuffer();
  const square = (size: number) =>
    sharp(master).resize(size, size, { fit: "cover", position: "centre" }).png().toBuffer();
  // Maskable: launchers crop it to their own shape (circle / squircle) and fill the
  // whole tile with it. Opaque artwork is already a full tile, so it goes edge to edge —
  // padding it would show a band of background colour around it. A transparent logo
  // sits at 80% on the background so the crop cannot clip it.
  const { isOpaque } = await sharp(master).stats();
  const maskable = isOpaque
    ? await square(512)
    : await sharp({ create: { width: 512, height: 512, channels: 4, background } })
        .composite([{
          input: await sharp(master).resize(410, 410, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer(),
          gravity: "centre",
        }])
        .png()
        .toBuffer();
  // iOS shows transparency as black: flatten the touch icon onto the background.
  const appleTouch = await sharp(master)
    .resize(180, 180, { fit: "cover", position: "centre" })
    .flatten({ background })
    .png()
    .toBuffer();
  const file = (path: string, buf: Buffer): InMemoryFile => ({
    path: `public${path}`,
    content: buf.toString("base64"),
    encoding: "base64",
  });
  return [
    file(PWA_ICON_PATHS.icon192, await square(192)),
    file(PWA_ICON_PATHS.icon512, await square(512)),
    file(PWA_ICON_PATHS.maskable512, maskable),
    file(PWA_ICON_PATHS.appleTouch, appleTouch),
    file(PWA_ICON_PATHS.appleTouchPrecomposed, appleTouch),
  ];
}

/**
 * The staff app's icons: the SDC symbol on {@link MANAGE_ICON_BACKGROUND}, at 78% of the
 * tile for the regular and iOS icons and 64% for the maskable one (inside the 80% safe
 * zone a launcher's circle crop keeps).
 */
async function buildManageIcons(input: ImageRefContext): Promise<InMemoryFile[]> {
  const logo = await resolveImageRefBytes(MANAGE_ICON_SOURCE, input);
  const tile = async (size: number, share: number) => {
    const inner = Math.round(size * share);
    const composed = await sharp({ create: { width: size, height: size, channels: 4, background: MANAGE_ICON_BACKGROUND } })
      .composite([{ input: await sharp(logo).resize(inner, inner, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer(), gravity: "centre" }])
      .png()
      .toBuffer();
    // sharp composites last in its pipeline, so the alpha channel is dropped in a second pass.
    return sharp(composed).flatten({ background: MANAGE_ICON_BACKGROUND }).png().toBuffer();
  };
  const file = (path: string, buf: Buffer): InMemoryFile => ({ path: `public${path}`, content: buf.toString("base64"), encoding: "base64" });
  return [
    file(MANAGE_APP_PATHS.icon192, await tile(192, 0.78)),
    file(MANAGE_APP_PATHS.icon512, await tile(512, 0.78)),
    file(MANAGE_APP_PATHS.maskable512, await tile(512, 0.64)),
    file(MANAGE_APP_PATHS.appleTouch, await tile(180, 0.78)),
  ];
}

export interface BuildPwaResult {
  files: InMemoryFile[];
  /** Non-fatal warning when the icon could not be used. */
  error?: string;
}

export async function buildPwaFiles(
  input: ImageRefContext & {
    pageData: Record<string, unknown>;
    version?: string;
    /**
     * The Notifications plugin is `ready` (server/shared/app-plugins.ts: app mode +
     * switch + a valid app backend + a valid push key) — the generator's one
     * `resolveAppPlugins` call. Only then does sw.js carry the push handlers.
     */
    notificationsReady?: boolean;
    /** The site's validated VAPID public key (resolveAppBackendConfig), baked into sw.js for pushsubscriptionchange. */
    pushPublicKey?: string;
    /** The QR code wristbands plugin is `ready` (the /manage route ships): the staff app is emitted too. */
    manageReady?: boolean;
  },
): Promise<BuildPwaResult> {
  if (input.pageData.app_mode !== true) return { files: [] };
  const config = resolvePwaConfig(input.pageData);

  let icons: InMemoryFile[] = [];
  let error: string | undefined;
  if (config.iconRef) {
    try {
      icons = await buildIcons(await resolveImageRefBytes(config.iconRef, input), config);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      getLogger().warn({ err, message }, "pwa: app icon unusable — exporting without home-screen icons");
      error = `App icon could not be used: ${message}`;
    }
  }

  // The staff app (/manage): its manifest only with its icons, so a failure never leaves
  // an installable organizer screen with a letter tile.
  let manageFiles: InMemoryFile[] = [];
  if (input.manageReady === true) {
    try {
      const manageIcons = await buildManageIcons(input);
      const manifest = buildManageManifest(config, resolveAppIdentity(input.pageData).manageName);
      manageFiles = [{ path: `public${MANAGE_APP_PATHS.manifest}`, content: manifest, encoding: "utf8" }, ...manageIcons];
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      getLogger().warn({ err, message }, "pwa: staff app icons failed — /manage installs as the attendee app");
      error = error ? `${error}; staff app icons could not be built: ${message}` : `Staff app icons could not be built: ${message}`;
    }
  }

  const version = input.version ?? Date.now().toString(36);
  const text = (path: string, content: string): InMemoryFile => ({ path, content, encoding: "utf8" });
  return {
    files: [
      text("public/manifest.webmanifest", buildManifest(config, icons.length > 0)),
      // Push handlers only with the Notifications plugin `ready` (a valid backend and
      // push key too): an app that cannot subscribe gets no push-capable worker.
      text("public/sw.js", buildServiceWorker(version, input.notificationsReady === true
        ? {
            appName: config.name,
            icon: icons.length > 0 ? PWA_ICON_PATHS.icon192 : undefined,
            kindPrefixes: pushKindPrefixes(typeof input.pageData.default_language === "string" ? input.pageData.default_language.trim() || undefined : undefined),
            publicKey: input.pushPublicKey || undefined,
          }
        : undefined)),
      text("public/version.json", JSON.stringify({ build: version })),
      ...icons,
      ...manageFiles,
    ],
    error,
  };
}
