// @vitest-environment node
import { describe, it, expect, vi, afterEach } from "vitest";
import sharp from "sharp";
import { buildManifest, buildPwaFiles, buildServiceWorker, resolvePwaConfig } from "../pwa-assets.js";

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
    function loadPushWorker(windows: { focus: () => Promise<void>; postMessage: (m: unknown) => void }[]) {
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
      new Function("self", "caches", "fetch", "Response", "URL", buildServiceWorker("t", { appName: "BB26", icon: "/app-icons/icon-192.png" }))(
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
      expect(shown).toEqual([{ title: "Doors open", options: { body: "Now", data: { id: "a1", title: "Doors open", body: "Now", url: "/schedule" }, tag: "a1", renotify: true, icon: "/app-icons/icon-192.png", badge: "/app-icons/icon-192.png" } }]);
      expect(posted).toEqual([{ type: "PUSH_RECEIVED", title: "Doors open", body: "Now", url: "/schedule" }]);
    });

    it("falls back to the app name and never opens a foreign URL", async () => {
      const { push, shown } = loadPushWorker([]);
      let pending: Promise<unknown> | undefined;
      push({ data: { json: () => ({ body: "x", url: "https://evil.test/phish" }) }, waitUntil: (p) => { pending = p; } });
      await pending;
      expect(shown[0]?.title).toBe("BB26");
      expect((shown[0]?.options.data as { url: string }).url).toBe("/");
    });

    it.each([
      ["protocol-relative", "//evil.test/p"],
      ["backslash path", "/\\evil.test/p"],
      ["tab-smuggled slashes", "/\t/evil.test/p"],
      ["origin-prefixed host", "https://app.test.evil.test/p"],
      ["origin with credentials", "https://app.test@evil.test/p"],
      ["other scheme", "javascript:alert(1)"],
    ])("never opens a foreign URL: %s", async (_name, url) => {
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

    it("tapping the notification focuses an open window, or opens the app with only the announcement id in the URL", async () => {
      const id = "b0000000-0000-4000-8000-000000000001";
      const posted: unknown[] = [];
      const focus = vi.fn(() => Promise.resolve());
      const withWindow = loadPushWorker([{ focus, postMessage: (m) => posted.push(m) }]);
      let pending: Promise<unknown> | undefined;
      withWindow.click({ notification: { close: () => undefined, data: { id, title: "Doors open", body: "Now", url: "/schedule" } }, waitUntil: (p) => { pending = p; } });
      await pending;
      expect(focus).toHaveBeenCalled();
      expect(posted).toEqual([{ type: "NOTIFICATION_CLICK", title: "Doors open", body: "Now", url: "/schedule" }]);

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
    function loadWorker(network: () => Promise<unknown>, cached: Record<string, unknown>) {
      const listeners: Record<string, (event: FetchEvent) => void> = {};
      const self = {
        location: { origin: "https://app.test" },
        addEventListener: (type: string, fn: (event: FetchEvent) => void) => { listeners[type] = fn; },
      };
      const caches = {
        match: (req: { url: string } | string) => {
          const key = typeof req === "string" ? req : new URL(req.url).pathname;
          return Promise.resolve(cached[key]);
        },
        open: () => Promise.resolve({ put: () => Promise.resolve() }),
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
      return { navigate, fetchPath, errorResponse };
    }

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

    it("leaves the home-screen icons to the network", () => {
      const { fetchPath } = loadWorker(() => Promise.resolve({}), {});
      expect(fetchPath("/apple-touch-icon.png")).toBe(false);
      expect(fetchPath("/apple-touch-icon-precomposed.png")).toBe(false);
      expect(fetchPath("/app-icons/icon-192.png")).toBe(false);
      expect(fetchPath("/branding/logo.png")).toBe(true);
    });

    it("answers offline from the cache, or with a network error when nothing is cached", async () => {
      const home = { home: true };
      await expect(loadWorker(() => Promise.reject(new Error("offline")), { "/": home }).navigate("/about")).resolves.toBe(home);
      const empty = loadWorker(() => Promise.reject(new Error("offline")), {});
      await expect(empty.navigate("/about")).resolves.toBe(empty.errorResponse);
    });
  });
});
