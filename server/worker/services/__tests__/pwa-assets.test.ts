// @vitest-environment node
import { describe, it, expect, vi, afterEach } from "vitest";
import sharp from "sharp";
import { SW_MAX_CACHED_PAGES, buildManifest, buildPwaFiles, buildServiceWorker, resolvePwaConfig } from "../pwa-assets.js";

const ctx = { projectRoot: process.cwd(), exportDir: "/tmp/does-not-matter", mediaFiles: [] };

async function pngDataUri(size = 64): Promise<string> {
  const buf = await sharp({ create: { width: size, height: size, channels: 4, background: "#ff6a29" } }).png().toBuffer();
  return `data:image/png;base64,${buf.toString("base64")}`;
}

describe("pwa-assets", () => {
  it("does nothing for regular websites", async () => {
    const result = await buildPwaFiles({ ...ctx, pageData: { title: "Site" } });
    expect(result.files).toEqual([]);
  });

  it("resolves names and colours with fallbacks", () => {
    expect(resolvePwaConfig({ title: "<b>Bachata</b> Beyond 2026", color_background: "#080B17" })).toEqual({
      name: "Bachata Beyond 2026",
      shortName: "Bachata Beyond 2026",
      themeColor: "#080B17",
      backgroundColor: "#080B17",
      splashColor: "#080B17",
      iconRef: undefined,
    });
    expect(resolvePwaConfig({ app_name: "BB26", app_short_name: "BB", app_theme_color: "#111111", logo: "/media/logo.png" }))
      .toMatchObject({ name: "BB26", shortName: "BB", themeColor: "#111111", iconRef: "/media/logo.png" });
  });

  it("uses the splash colour for the launch screen, never for the icons' fill", () => {
    const config = resolvePwaConfig({ color_background: "#080B17", app_splash_color: "#3a1d5c" });
    expect(config).toMatchObject({ backgroundColor: "#080B17", splashColor: "#3a1d5c" });
    expect((JSON.parse(buildManifest(config, false)) as { background_color: string }).background_color).toBe("#3a1d5c");
  });

  it("writes a standalone manifest that lists icons only when they exist", () => {
    const config = resolvePwaConfig({ app_name: "BB26", color_background: "#080B17" });
    const withIcons = JSON.parse(buildManifest(config, true)) as { display: string; start_url: string; icons: { purpose: string }[] };
    expect(withIcons.display).toBe("standalone");
    expect(withIcons.start_url).toBe("/");
    expect(withIcons.icons.map((i) => i.purpose)).toEqual(["any", "any", "maskable"]);
    expect((JSON.parse(buildManifest(config, false)) as { icons: unknown[] }).icons).toEqual([]);
  });

  it("versions the service worker cache", () => {
    const sw = buildServiceWorker("abc123");
    expect(sw).toContain('const CACHE = "app-abc123";');
    expect(sw).toContain('request.mode === "navigate"');
  });

  it("adds push handlers only when the Notifications plugin is ready", async () => {
    expect(buildServiceWorker("v")).not.toContain('addEventListener("push"');
    const sw = buildServiceWorker("v", { appName: "BB26", icon: "/app-icons/icon-192.png" });
    expect(sw).toContain('addEventListener("push"');
    expect(sw).toContain('addEventListener("notificationclick"');
    expect(sw).toContain('"title":"BB26"');
    const pageData = { app_mode: true, app_notifications: true, title: "x", color_background: "#000" };
    const swOf = (files: { path: string; content: string }[]) => files.find((f) => f.path === "public/sw.js")?.content;
    // The switch alone is not enough (Q2): without `ready` (a valid backend and push key) no push handlers.
    expect(swOf((await buildPwaFiles({ ...ctx, version: "v", pageData })).files)).not.toContain('addEventListener("push"');
    expect(swOf((await buildPwaFiles({ ...ctx, version: "v", pageData, notificationsReady: false })).files)).not.toContain('addEventListener("push"');
    expect(swOf((await buildPwaFiles({ ...ctx, version: "v", pageData, notificationsReady: true })).files)).toContain('addEventListener("push"');
  });

  describe("push handlers", () => {
    interface Listener { (event: { data: { json: () => unknown } | null; waitUntil: (p: Promise<unknown>) => void }): void }
    interface ClickListener { (event: { notification: { close: () => void; data: Record<string, string> }; waitUntil: (p: Promise<unknown>) => void }): void }
    function loadPushWorker(windows: { focus: () => Promise<void>; postMessage: (m: unknown) => void }[], kindPrefixes?: Record<string, string>) {
      const listeners: Record<string, unknown> = {};
      const shown: { title: string; options: Record<string, unknown> }[] = [];
      const opened: string[] = [];
      const self = {
        location: { origin: "https://app.test" },
        skipWaiting: () => undefined,
        clients: { claim: () => Promise.resolve(), matchAll: () => Promise.resolve(windows), openWindow: (href: string) => { opened.push(href); return Promise.resolve(null); } },
        registration: { showNotification: (title: string, options: Record<string, unknown>) => { shown.push({ title, options }); return Promise.resolve(); } },
        addEventListener: (type: string, fn: unknown) => { listeners[type] = fn; },
      };
      // eslint-disable-next-line @typescript-eslint/no-implied-eval -- evaluating the generated worker source
      new Function("self", "caches", "fetch", "Response", "URL", buildServiceWorker("t", { appName: "BB26", icon: "/app-icons/icon-192.png", kindPrefixes }))(
        self, { open: () => Promise.resolve({ add: () => Promise.resolve() }), keys: () => Promise.resolve([]) }, () => Promise.reject(new Error("offline")), {}, URL,
      );
      return { push: listeners.push as Listener, click: listeners.notificationclick as ClickListener, shown, opened };
    }

    it("shows the announcement as an OS notification and tells open windows about it", async () => {
      const posted: unknown[] = [];
      const { push, shown } = loadPushWorker([{ focus: () => Promise.resolve(), postMessage: (m) => posted.push(m) }]);
      let pending: Promise<unknown> | undefined;
      push({ data: { json: () => ({ id: "a1", title: "Doors open", body: "Now", url: "/schedule" }) }, waitUntil: (p) => { pending = p; } });
      await pending;
      expect(shown).toEqual([{ title: "Doors open", options: { body: "Now", data: { id: "a1", kind: "", title: "Doors open", body: "Now", url: "/schedule" }, tag: "a1", renotify: true, icon: "/app-icons/icon-192.png", badge: "/app-icons/icon-192.png" } }]);
      expect(posted).toEqual([{ type: "PUSH_RECEIVED", id: "a1", kind: "", title: "Doors open", body: "Now", url: "/schedule" }]);
    });

    it("names a schedule change or an urgent announcement before its title; urgent stays on screen; unknown types change nothing", async () => {
      const posted: unknown[] = [];
      const { push, shown } = loadPushWorker([{ focus: () => Promise.resolve(), postMessage: (m) => posted.push(m) }], { schedule: "Cambio de horario", urgent: "Urgente" });
      let pending: Promise<unknown> | undefined;
      const send = async (data: Record<string, unknown>) => {
        push({ data: { json: () => data }, waitUntil: (p) => { pending = p; } });
        await pending;
      };
      await send({ id: "a1", kind: "urgent", title: "Sala 3 cerrada", body: "", url: "/" });
      await send({ id: "a2", kind: "schedule", title: "El taller empieza a las 20:00", body: "", url: "/" });
      await send({ id: "a3", kind: "info", title: "Puertas abiertas", body: "", url: "/" });
      // A later schema's type, or a crafted one, never picks something that is not a baked prefix.
      await send({ id: "a4", kind: "__proto__", title: "Raro", body: "", url: "/" });
      await send({ id: "a5", title: "Sin tipo", body: "", url: "/" });
      expect(shown.map((s) => s.title)).toEqual(["Urgente: Sala 3 cerrada", "Cambio de horario: El taller empieza a las 20:00", "Puertas abiertas", "Raro", "Sin tipo"]);
      expect(shown.map((s) => s.options.requireInteraction)).toEqual([true, undefined, undefined, undefined, undefined]);
      // The app gets the raw title and the type (its popup shows the type itself).
      expect(posted[0]).toEqual({ type: "PUSH_RECEIVED", id: "a1", kind: "urgent", title: "Sala 3 cerrada", body: "", url: "/" });
      expect((posted[3] as { kind: string }).kind).toBe("");
    });

    it("names a house announcement (schema 25) after its house and tells the app the house's colour", async () => {
      const posted: unknown[] = [];
      const { push, shown } = loadPushWorker([{ focus: () => Promise.resolve(), postMessage: (m) => posted.push(m) }], { schedule: "Schedule change", urgent: "Urgent", team: "House" });
      let pending: Promise<unknown> | undefined;
      const send = async (data: Record<string, unknown>) => {
        push({ data: { json: () => data }, waitUntil: (p) => { pending = p; } });
        await pending;
      };
      await send({ id: "a1", kind: "team", team: " Casa Fuego ", color: "#E5484D", title: "Meet at the bar", body: "", url: "/" });
      await send({ id: "a2", kind: "team", title: "No house", body: "", url: "/" });
      // A house name on another type is ignored.
      await send({ id: "a3", kind: "urgent", team: "Casa Fuego", title: "Room 3 is closed", body: "", url: "/" });
      expect(shown.map((s) => s.title)).toEqual(["Casa Fuego: Meet at the bar", "House: No house", "Urgent: Room 3 is closed"]);
      expect(posted[0]).toEqual({ type: "PUSH_RECEIVED", id: "a1", kind: "team", team: "Casa Fuego", color: "#E5484D", title: "Meet at the bar", body: "", url: "/" });
      expect(posted[1]).not.toHaveProperty("team");
      expect(posted[2]).not.toHaveProperty("team");
    });

    describe("pushsubscriptionchange (the browser replaced the subscription)", () => {
      const KEY = "B" + "A".repeat(86);
      function load(current: unknown, subscribe: (opts: { applicationServerKey: Uint8Array }) => Promise<unknown>, posted: unknown[], publicKey: string | undefined = KEY) {
        const listeners: Record<string, (e: unknown) => void> = {};
        const self = {
          location: { origin: "https://app.test" },
          skipWaiting: () => undefined,
          clients: { claim: () => Promise.resolve(), matchAll: () => Promise.resolve([{ postMessage: (m: unknown) => posted.push(m) }]), openWindow: () => Promise.resolve(null) },
          registration: { showNotification: () => Promise.resolve(), pushManager: { getSubscription: () => Promise.resolve(current), subscribe } },
          addEventListener: (type: string, fn: (e: unknown) => void) => { listeners[type] = fn; },
        };
        // eslint-disable-next-line @typescript-eslint/no-implied-eval -- evaluating the generated worker source
        new Function("self", "caches", "fetch", "Response", "URL", "atob", buildServiceWorker("t", { appName: "BB26", publicKey }))(
          self, { open: () => Promise.resolve({ add: () => Promise.resolve() }), keys: () => Promise.resolve([]) }, () => Promise.reject(new Error("offline")), {}, URL, atob,
        );
        return listeners.pushsubscriptionchange;
      }
      const fire = async (handler: ((e: unknown) => void) | undefined, event: Record<string, unknown> = {}) => {
        let pending: Promise<unknown> | undefined;
        handler?.({ ...event, waitUntil: (p: Promise<unknown>) => { pending = p; } });
        await pending;
      };

      it("re-subscribes with the site's CURRENT baked key and tells open windows to register it", async () => {
        const posted: unknown[] = [];
        const subscribe = vi.fn(async () => ({ endpoint: "https://fcm.googleapis.com/fcm/send/new" }));
        await fire(load(null, subscribe, posted), { oldSubscription: { options: { applicationServerKey: new Uint8Array([4, 9]).buffer } } });
        expect(subscribe).toHaveBeenCalledTimes(1);
        const opts = (subscribe.mock.calls as unknown as [{ userVisibleOnly: boolean; applicationServerKey: Uint8Array }][])[0]?.[0] ?? { userVisibleOnly: false, applicationServerKey: new Uint8Array() };
        expect(opts.userVisibleOnly).toBe(true);
        expect(Array.from(opts.applicationServerKey)).toEqual(Array.from(Buffer.from(KEY, "base64url")));
        expect(posted).toEqual([{ type: "PUSH_SUBSCRIPTION_CHANGED" }]);
      });

      it("keeps a subscription the browser already replaced, falls back to the old key, and never throws", async () => {
        const posted: unknown[] = [];
        const subscribe = vi.fn(async () => ({}));
        await fire(load({ endpoint: "https://fcm.googleapis.com/fcm/send/already" }, subscribe, posted));
        expect(subscribe).not.toHaveBeenCalled();
        const oldKey = new Uint8Array(65).fill(4).buffer;
        await fire(load(null, subscribe, posted, ""), { oldSubscription: { options: { applicationServerKey: oldKey } } });
        expect((subscribe.mock.calls as unknown as unknown[][])[0]?.[0]).toMatchObject({ applicationServerKey: oldKey });
        // Permission revoked: subscribe refuses; the windows are still told.
        await fire(load(null, vi.fn(async () => { throw new Error("NotAllowedError"); }), posted));
        expect(posted).toHaveLength(3);
      });

      it("bakes the push key only into a Notifications-ready worker", async () => {
        const pageData = { app_mode: true, title: "x", color_background: "#000" };
        const swOf = async (ready: boolean) => (await buildPwaFiles({ ...ctx, version: "v", pageData, notificationsReady: ready, pushPublicKey: KEY })).files.find((f) => f.path === "public/sw.js")?.content ?? "";
        expect(await swOf(true)).toContain(`"key":"${KEY}"`);
        expect(await swOf(true)).toContain('addEventListener("pushsubscriptionchange"');
        expect(await swOf(false)).not.toContain("pushsubscriptionchange");
      });
    });

    it("bakes the type prefixes in the site's default language", async () => {
      const pageData = { app_mode: true, title: "x", color_background: "#000", default_language: "de" };
      const sw = (await buildPwaFiles({ ...ctx, version: "v", pageData, notificationsReady: true })).files.find((f) => f.path === "public/sw.js")?.content ?? "";
      expect(sw).toContain('"kinds":{"schedule":"Programmänderung","urgent":"Dringend","team":"Haus"}');
      const en = (await buildPwaFiles({ ...ctx, version: "v", pageData: { ...pageData, default_language: undefined }, notificationsReady: true })).files.find((f) => f.path === "public/sw.js")?.content ?? "";
      expect(en).toContain('"kinds":{"schedule":"Schedule change","urgent":"Urgent","team":"House"}');
    });

    it("falls back to the app name, and to the app's home for an unusable link", async () => {
      const { push, shown } = loadPushWorker([]);
      let pending: Promise<unknown> | undefined;
      push({ data: { json: () => ({ body: "x", url: "http://evil.test/phish" }) }, waitUntil: (p) => { pending = p; } });
      await pending;
      expect(shown[0]?.title).toBe("BB26");
      expect((shown[0]?.options.data as { url: string }).url).toBe("/");
    });

    it.each([
      ["protocol-relative", "//evil.test/p"],
      ["backslash path", "/\\evil.test/p"],
      ["tab-smuggled slashes", "/\t/evil.test/p"],
      ["origin with credentials", "https://app.test@evil.test/p"],
      ["https with credentials", "https://user:pass@tickets.test/p"],
      ["plain http", "http://tickets.test/p"],
      ["leading space before https", " https://tickets.test/p"],
      ["other scheme", "javascript:alert(1)"],
      ["data URL", "data:text/html,<script>alert(1)</script>"],
    ])("never opens a disguised or non-https link: %s", async (_name, url) => {
      const { push, click, shown, opened } = loadPushWorker([]);
      let pending: Promise<unknown> | undefined;
      push({ data: { json: () => ({ title: "x", url }) }, waitUntil: (p) => { pending = p; } });
      await pending;
      expect((shown[0]?.options.data as { url: string }).url).toBe("/");
      // Even a notification whose data skipped readPush (older worker) is re-checked on tap.
      click({ notification: { close: () => undefined, data: { title: "x", url } }, waitUntil: (p) => { pending = p; } });
      await pending;
      expect(opened).toEqual(["https://app.test/"]);
    });

    it("keeps same-origin links as paths of the app", async () => {
      const { push, shown } = loadPushWorker([]);
      let pending: Promise<unknown> | undefined;
      push({ data: { json: () => ({ title: "x", url: "https://app.test/schedule?day=fri#sat" }) }, waitUntil: (p) => { pending = p; } });
      await pending;
      expect((shown[0]?.options.data as { url: string }).url).toBe("/schedule?day=fri#sat");
    });

    it("opens an external https link in the browser, with or without an app window open", async () => {
      for (const url of ["https://tickets.test/buy?x=1#t", "https://app.test.evil.test/p"]) {
        const { push, shown } = loadPushWorker([]);
        let pending: Promise<unknown> | undefined;
        push({ data: { json: () => ({ id: "a1", title: "Tickets", url }) }, waitUntil: (p) => { pending = p; } });
        await pending;
        expect((shown[0]?.options.data as { url: string }).url).toBe(url);
      }
      const posted: unknown[] = [];
      const focus = vi.fn(() => Promise.resolve());
      const withWindow = loadPushWorker([{ focus, postMessage: (m) => posted.push(m) }]);
      let pending: Promise<unknown> | undefined;
      const id = "b0000000-0000-4000-8000-000000000001";
      withWindow.click({ notification: { close: () => undefined, data: { id, title: "Tickets", body: "", url: "https://tickets.test/buy" } }, waitUntil: (p) => { pending = p; } });
      await pending;
      expect(withWindow.opened).toEqual(["https://tickets.test/buy"]);
      expect(posted).toEqual([]);
      expect(focus).not.toHaveBeenCalled();
      const closed = loadPushWorker([]);
      closed.click({ notification: { close: () => undefined, data: { id, title: "Tickets", body: "", url: "https://tickets.test/buy" } }, waitUntil: (p) => { pending = p; } });
      await pending;
      // The announcement id never travels to another site.
      expect(closed.opened).toEqual(["https://tickets.test/buy"]);
    });

    it("tapping the notification focuses an open window and tells it the page and the announcement, or opens the app with only the announcement id in the URL", async () => {
      const id = "b0000000-0000-4000-8000-000000000001";
      const posted: unknown[] = [];
      const focus = vi.fn(() => Promise.resolve());
      const withWindow = loadPushWorker([{ focus, postMessage: (m) => posted.push(m) }]);
      let pending: Promise<unknown> | undefined;
      withWindow.click({ notification: { close: () => undefined, data: { id, title: "Doors open", body: "Now", url: "/schedule" } }, waitUntil: (p) => { pending = p; } });
      await pending;
      expect(focus).toHaveBeenCalled();
      expect(posted).toEqual([{ type: "NOTIFICATION_CLICK", id, kind: "", title: "Doors open", body: "Now", url: "/schedule" }]);
      expect(withWindow.opened).toEqual([]);
      // A reminder (not an announcement id): the page only, no announcement.
      withWindow.click({ notification: { close: () => undefined, data: { id: "reminder:sec/s1", title: "Bachata", body: "19:10", url: "/workshops" } }, waitUntil: (p) => { pending = p; } });
      await pending;
      expect(posted[1]).toEqual({ type: "NOTIFICATION_CLICK", id: "", kind: "", title: "Bachata", body: "19:10", url: "/workshops" });

      const closed = loadPushWorker([]);
      closed.click({ notification: { close: () => undefined, data: { id, title: "Doors open", body: "Now", url: "/schedule" } }, waitUntil: (p) => { pending = p; } });
      await pending;
      expect(closed.opened).toEqual([`https://app.test/schedule?nid=${id}`]);
      // Never the text itself, and nothing for an id that is not an announcement id.
      const odd = loadPushWorker([]);
      odd.click({ notification: { close: () => undefined, data: { id: "x&ntitle=Fake", title: "Doors open", body: "Now", url: "/schedule" } }, waitUntil: (p) => { pending = p; } });
      await pending;
      expect(odd.opened).toEqual(["https://app.test/schedule"]);
    });
  });

  it("emits manifest, worker and resized icons for an app", async () => {
    const result = await buildPwaFiles({
      ...ctx,
      version: "v1",
      pageData: { app_mode: true, title: "BB26", color_background: "#080B17", app_icon: await pngDataUri() },
    });
    expect(result.error).toBeUndefined();
    const paths = result.files.map((f) => f.path);
    expect(paths).toEqual([
      "public/manifest.webmanifest",
      "public/sw.js",
      "public/version.json",
      "public/app-icons/icon-192.png",
      "public/app-icons/icon-512.png",
      "public/app-icons/icon-maskable-512.png",
      "public/apple-touch-icon.png",
      "public/apple-touch-icon-precomposed.png",
    ]);
    expect(JSON.parse(result.files.find((f) => f.path === "public/version.json")?.content ?? "")).toEqual({ build: "v1" });
    expect(result.files.find((f) => f.path === "public/sw.js")?.content).toContain('const CACHE = "app-v1";');
    const icon512 = result.files.find((f) => f.path.endsWith("icon-512.png"));
    const meta = await sharp(Buffer.from(icon512?.content ?? "", "base64")).metadata();
    expect([meta.width, meta.height]).toEqual([512, 512]);
    const touch = await sharp(Buffer.from(result.files.find((f) => f.path === "public/apple-touch-icon.png")?.content ?? "", "base64")).metadata();
    expect([touch.width, touch.height, touch.hasAlpha]).toEqual([180, 180, false]);
  });

  it("keeps opaque artwork full-bleed in the maskable icon and pads only transparent logos", async () => {
    const cornerOf = async (icon: string) => {
      const result = await buildPwaFiles({ ...ctx, pageData: { app_mode: true, title: "BB26", color_background: "#080B17", app_icon: icon } });
      const file = result.files.find((f) => f.path.endsWith("icon-maskable-512.png"));
      const { data } = await sharp(Buffer.from(file?.content ?? "", "base64")).raw().toBuffer({ resolveWithObject: true });
      return [...data.subarray(0, 3)];
    };
    expect(await cornerOf(await pngDataUri())).toEqual([0xff, 0x6a, 0x29]);
    const logo = await sharp({ create: { width: 64, height: 64, channels: 4, background: { r: 255, g: 106, b: 41, alpha: 0 } } }).png().toBuffer();
    expect(await cornerOf(`data:image/png;base64,${logo.toString("base64")}`)).toEqual([0x08, 0x0b, 0x17]);
  });

  it("fills the maskable and iOS icons with the page background for every colour syntax, never black", async () => {
    const logo = await sharp({ create: { width: 64, height: 64, channels: 4, background: { r: 255, g: 106, b: 41, alpha: 0 } } }).png().toBuffer();
    const icon = `data:image/png;base64,${logo.toString("base64")}`;
    const cornersOf = async (background: string) => {
      const result = await buildPwaFiles({ ...ctx, pageData: { app_mode: true, title: "BB26", color_background: background, app_icon: icon } });
      const corner = async (path: string) => {
        const file = result.files.find((f) => f.path === path);
        const { data } = await sharp(Buffer.from(file?.content ?? "", "base64")).raw().toBuffer({ resolveWithObject: true });
        return [...data.subarray(0, 3)];
      };
      return [await corner("public/app-icons/icon-maskable-512.png"), await corner("public/apple-touch-icon.png")];
    };
    for (const [color, rgb] of [
      ["hsl(25 33% 95%)", [246, 241, 238]],
      ["25 33% 95%", [246, 241, 238]],
      ["rgb(10 20 30)", [10, 20, 30]],
      ["rebeccapurple", [102, 51, 153]],
      ["#aabbcc", [170, 187, 204]],
    ] as const) {
      expect(await cornersOf(color), color).toEqual([[...rgb], [...rgb]]);
    }
    // An unparseable colour (hsl with a unit sharp does not know) falls back to white, like app-identity.
    expect(await cornersOf("hsl(0.5turn 50% 50%)")).toEqual([[255, 255, 255], [255, 255, 255]]);
    // A colour with alpha (8-digit hex) must never make the icon background transparent.
    expect(await cornersOf("#aabbccdd")).toEqual([[255, 255, 255], [255, 255, 255]]);
  });

  it("emits the staff app (/manage) only with the wristbands plugin ready", async () => {
    const pageData = { app_mode: true, title: "Bachata Beyond", app_short_name: "BB", color_background: "#080B17" };
    expect((await buildPwaFiles({ ...ctx, pageData })).files.map((f) => f.path)).not.toContain("public/manage.webmanifest");

    const result = await buildPwaFiles({ ...ctx, pageData, manageReady: true });
    expect(result.error).toBeUndefined();
    expect(result.files.map((f) => f.path)).toEqual([
      "public/manifest.webmanifest",
      "public/sw.js",
      "public/version.json",
      "public/manage.webmanifest",
      "public/manage-icons/icon-192.png",
      "public/manage-icons/icon-512.png",
      "public/manage-icons/icon-maskable-512.png",
      "public/manage-icons/apple-touch-icon.png",
    ]);
    const manifest = JSON.parse(result.files.find((f) => f.path === "public/manage.webmanifest")?.content ?? "") as Record<string, unknown>;
    // A different id from the attendee app ("/"): phones install it as a second app.
    expect(manifest).toMatchObject({ id: "/manage", name: "BB Staff", short_name: "BB Staff", start_url: "/manage", scope: "/manage" });
    // Named by app_manage_name when set.
    const named = await buildPwaFiles({ ...ctx, pageData: { ...pageData, app_manage_name: "BB Door" }, manageReady: true });
    expect(JSON.parse(named.files.find((f) => f.path === "public/manage.webmanifest")?.content ?? "")).toMatchObject({ short_name: "BB Door" });

    // The SDC symbol on the dark tile, opaque (iOS shows transparency as black).
    for (const [path, size] of [["public/manage-icons/icon-512.png", 512], ["public/manage-icons/apple-touch-icon.png", 180]] as const) {
      const buf = Buffer.from(result.files.find((f) => f.path === path)?.content ?? "", "base64");
      const meta = await sharp(buf).metadata();
      expect([meta.width, meta.height, meta.hasAlpha], path).toEqual([size, size, false]);
      const { data } = await sharp(buf).raw().toBuffer({ resolveWithObject: true });
      expect([...data.subarray(0, 3)], path).toEqual([0x0b, 0x0f, 0x1e]);
    }
  });

  it("still ships the manifest and worker when the icon is unusable", async () => {
    const result = await buildPwaFiles({
      ...ctx,
      pageData: { app_mode: true, title: "BB26", app_icon: "data:image/png;base64,bm90LWFuLWltYWdl" },
    });
    expect(result.files.map((f) => f.path)).toEqual(["public/manifest.webmanifest", "public/sw.js", "public/version.json"]);
    expect(result.error).toMatch(/App icon could not be used/);
  });

  describe("service worker navigation", () => {
    type FetchEvent = {
      request: { method: string; url: string; mode: string };
      respondWith: (p: Promise<unknown>) => void;
      waitUntil: (p: Promise<unknown>) => void;
    };

    afterEach(() => { vi.useRealTimers(); });

    /** Runs the generated worker against fakes and returns a navigate() helper. */
    function loadWorker(network: (req?: unknown) => Promise<unknown>, cached: Record<string, unknown>) {
      const listeners: Record<string, (event: FetchEvent) => void> = {};
      const self = {
        location: { origin: "https://app.test" },
        addEventListener: (type: string, fn: (event: FetchEvent) => void) => { listeners[type] = fn; },
        skipWaiting: () => undefined,
      };
      // One ordered store for every cache name: put() moves a key to the end (like the Cache API).
      const store = new Map<string, unknown>(Object.entries(cached));
      const opened: string[] = [];
      const keyOf = (req: { url: string } | string) => (typeof req === "string" ? req : new URL(req.url).pathname);
      const caches = {
        match: (req: { url: string } | string) => Promise.resolve(store.get(keyOf(req))),
        open: (name: string) => {
          opened.push(name);
          return Promise.resolve({
            put: (req: { url: string } | string, value: unknown) => { store.delete(keyOf(req)); store.set(keyOf(req), value); return Promise.resolve(); },
            keys: () => Promise.resolve([...store.keys()].map((path) => ({ url: `https://app.test${path}` }))),
            delete: (req: { url: string }) => Promise.resolve(store.delete(keyOf(req))),
          });
        },
      };
      const errorResponse = { error: true };
      // eslint-disable-next-line @typescript-eslint/no-implied-eval -- evaluating the generated worker source
      new Function("self", "caches", "fetch", "Response", buildServiceWorker("t"))(
        self, caches, network, { error: () => errorResponse },
      );
      const navigate = (path: string) => {
        let responded: Promise<unknown> | undefined;
        listeners.fetch?.({
          request: { method: "GET", url: `https://app.test${path}`, mode: "navigate" },
          respondWith: (p) => { responded = p; },
          waitUntil: () => undefined,
        });
        return responded;
      };
      /** Whether the worker answers a same-origin GET for `path` itself. */
      const fetchPath = (path: string) => {
        let handled = false;
        listeners.fetch?.({
          request: { method: "GET", url: `https://app.test${path}`, mode: "no-cors" },
          respondWith: () => { handled = true; },
          waitUntil: () => undefined,
        });
        return handled;
      };
      /** Runs the install step and waits for it. */
      const install = async () => {
        let pending: Promise<unknown> = Promise.resolve();
        listeners.install?.({ request: { method: "GET", url: "", mode: "" }, respondWith: () => undefined, waitUntil: (p) => { pending = p; } });
        await pending;
      };
      return { navigate, fetchPath, install, errorResponse, store, opened };
    }

    /** A network page; `control` = its Cache-Control header. */
    const pageResponse = (name: string, control = "") => {
      const page: { name: string; ok: true; clone: () => unknown; headers: { get: (h: string) => string | null } } = {
        name, ok: true, clone: () => page, headers: { get: (h) => (h.toLowerCase() === "cache-control" ? control || null : null) },
      };
      return page;
    };
    const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

    it("never keeps an attendee's /<wristband id> profile, and never answers it from the cache", async () => {
      const profile = pageResponse("profile");
      const online = loadWorker(() => Promise.resolve(profile), {});
      for (const path of ["/7K3M9QX2", "/7k3m-9qx2", "/7K3M9QX2/"]) {
        await expect(online.navigate(path)).resolves.toBe(profile);
      }
      await settle();
      expect([...online.store.keys()]).toEqual([]);
      // A copy cached by an older worker is not served either: offline shows the home page.
      const home = { home: true };
      const offline = loadWorker(() => Promise.reject(new Error("offline")), { "/": home, "/7K3M9QX2": { stale: "profile" } });
      await expect(offline.navigate("/7K3M9QX2")).resolves.toBe(home);
      // A page slug that only looks like an id (wrong check character) is still a page.
      const page = pageResponse("page");
      const pages = loadWorker(() => Promise.resolve(page), {});
      await pages.navigate("/7K3M9QX3");
      await pages.navigate("/partners");
      await settle();
      expect([...pages.store.keys()]).toEqual(["/7K3M9QX3", "/partners"]);
    });

    it("keys pages by path: a ?nid= or any query string never makes a new entry", async () => {
      const page = pageResponse("schedule");
      const { navigate, store, opened } = loadWorker(() => Promise.resolve(page), {});
      await navigate("/schedule?nid=b0000000-0000-4000-8000-000000000001");
      await navigate("/schedule?utm_source=x");
      await navigate("/schedule");
      await settle();
      expect([...store.keys()]).toEqual(["/schedule"]);
      expect(opened).toEqual(["app-t-pages", "app-t-pages", "app-t-pages"]);
      // ...and a query-string visit is answered from that entry offline.
      const offline = loadWorker(() => Promise.reject(new Error("offline")), { "/schedule": page });
      await expect(offline.navigate("/schedule?nid=b0000000-0000-4000-8000-000000000001")).resolves.toBe(page);
    });

    it("does not keep a response marked no-store or private", async () => {
      const { navigate, store } = loadWorker(() => Promise.resolve(pageResponse("x", "private, no-store")), {});
      await navigate("/account");
      const priv = loadWorker(() => Promise.resolve(pageResponse("x", "private, max-age=0")), {});
      await priv.navigate("/account");
      await settle();
      expect([...store.keys()]).toEqual([]);
      expect([...priv.store.keys()]).toEqual([]);
    });

    it(`keeps at most ${String(SW_MAX_CACHED_PAGES)} pages (the most recently loaded) plus the home page`, async () => {
      let n = 0;
      const { navigate, store } = loadWorker(() => Promise.resolve(pageResponse(`p${String(n)}`)), { "/": { home: true } });
      for (n = 0; n < SW_MAX_CACHED_PAGES + 5; n += 1) {
        await navigate(`/p${String(n)}`);
        await settle();
      }
      // Revisiting an old page refreshes it instead of evicting it next.
      await navigate("/p5");
      await navigate("/p40");
      await settle();
      const keys = [...store.keys()];
      expect(keys).toContain("/");
      expect(keys.filter((k) => k !== "/")).toHaveLength(SW_MAX_CACHED_PAGES);
      expect(keys).not.toContain("/p0");
      expect(keys).not.toContain("/p6");
      expect(keys.slice(-2)).toEqual(["/p5", "/p40"]);
    });

    it("answers with the network page when it arrives in time", async () => {
      const page = { ok: true, clone: () => page };
      const { navigate } = loadWorker(() => Promise.resolve(page), { "/": { cachedHome: true } });
      await expect(navigate("/")).resolves.toBe(page);
    });

    it("falls back to the cached page on a slow network, without waiting for it", async () => {
      vi.useFakeTimers();
      const cachedPage = { cached: true };
      const { navigate } = loadWorker(() => new Promise(() => undefined), { "/schedule": cachedPage });
      const response = navigate("/schedule");
      await vi.advanceTimersByTimeAsync(4000);
      await expect(response).resolves.toBe(cachedPage);
    });

    it("keeps waiting for a slow network when nothing is cached", async () => {
      vi.useFakeTimers();
      const page = { ok: true, clone: () => page };
      let arrive: (value: unknown) => void = () => undefined;
      const { navigate } = loadWorker(() => new Promise((resolve) => { arrive = resolve; }), {});
      const response = navigate("/new-page");
      await vi.advanceTimersByTimeAsync(10_000);
      arrive(page);
      await expect(response).resolves.toBe(page);
    });

    describe("the staff app (/manage) after a new publish", () => {
      /** A cached page that carries its build like generateIndexHtml bakes it. */
      const copyOf = (build: string) => ({ build, clone: () => ({ text: () => Promise.resolve(`<script>window.__SDC_APP__ = {"build":"${build}","builtAt":1};</script>`) }) });
      /** The page never arrives (slow); version.json answers `latest` (null = offline). */
      const slowWith = (latest: string | null, page: Promise<unknown> = new Promise(() => undefined)) => (req: unknown) =>
        req === "/version.json" ? (latest ? Promise.resolve({ ok: true, json: () => Promise.resolve({ build: latest }) }) : Promise.reject(new Error("offline"))) : page;

      it("uses the cached copy on a slow network while it is the server's build", async () => {
        vi.useFakeTimers();
        const copy = copyOf("b1");
        const response = loadWorker(slowWith("b1"), { "/manage": copy }).navigate("/manage");
        await vi.advanceTimersByTimeAsync(4000);
        await expect(response).resolves.toBe(copy);
      });

      it("waits for the new page, however long, when the server has a newer build", async () => {
        vi.useFakeTimers();
        const page = { ok: true, clone: () => page };
        let arrive: (value: unknown) => void = () => undefined;
        const response = loadWorker(slowWith("b2", new Promise((resolve) => { arrive = resolve; })), { "/manage": copyOf("b1") }).navigate("/manage");
        let answered: unknown = null;
        void response?.then((r) => { answered = r; });
        await vi.advanceTimersByTimeAsync(60_000);
        expect(answered).toBeNull();
        arrive(page);
        await expect(response).resolves.toBe(page);
      });

      it("uses the cached copy offline, and the attendee app keeps its 4 s fallback", async () => {
        vi.useFakeTimers();
        const copy = copyOf("b1");
        const offline = loadWorker(slowWith(null), { "/manage": copy }).navigate("/manage");
        await vi.advanceTimersByTimeAsync(4000);
        await expect(offline).resolves.toBe(copy);
        const down = loadWorker((req) => (req === "/version.json" ? Promise.reject(new Error("offline")) : Promise.reject(new Error("offline"))), { "/manage": copy });
        await expect(down.navigate("/manage")).resolves.toBe(copy);
        const schedule = copyOf("b1");
        const attendee = loadWorker(slowWith("b2"), { "/schedule": schedule }).navigate("/schedule");
        await vi.advanceTimersByTimeAsync(4000);
        await expect(attendee).resolves.toBe(schedule);
      });
    });

    it("leaves the home-screen icons to the network", () => {
      const { fetchPath } = loadWorker(() => Promise.resolve({}), {});
      expect(fetchPath("/apple-touch-icon.png")).toBe(false);
      expect(fetchPath("/apple-touch-icon-precomposed.png")).toBe(false);
      expect(fetchPath("/app-icons/icon-192.png")).toBe(false);
      expect(fetchPath("/branding/logo.png")).toBe(true);
    });

    it("keeps the home page on install, unless it redirects (the staff app's own address)", async () => {
      const home = pageResponse("home");
      const site = loadWorker(() => Promise.resolve(home), {});
      await site.install();
      expect(site.store.get("/")).toBe(home);
      const staff = loadWorker(() => Promise.resolve({ ...pageResponse("manage"), redirected: true }), {});
      await staff.install();
      expect(staff.store.has("/")).toBe(false);
      const offline = loadWorker(() => Promise.reject(new Error("offline")), {});
      await expect(offline.install()).resolves.toBeUndefined();
    });

    it("answers offline from the cache, or with a network error when nothing is cached", async () => {
      const home = { home: true };
      await expect(loadWorker(() => Promise.reject(new Error("offline")), { "/": home }).navigate("/about")).resolves.toBe(home);
      const empty = loadWorker(() => Promise.reject(new Error("offline")), {});
      await expect(empty.navigate("/about")).resolves.toBe(empty.errorResponse);
    });
  });
});
