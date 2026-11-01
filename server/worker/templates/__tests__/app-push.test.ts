// @vitest-environment node
/**
 * Behaviour of the published app's push fan-out (Notifications plugin). The
 * functions are lifted verbatim out of express-server.mjs (between its APP_PUSH
 * markers) and run with a mocked fetch and web-push, so these tests exercise the
 * exact code every exported server.js ships.
 */
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

interface Deps {
  fetch: typeof fetch;
  webpush: { sendNotification: (...args: unknown[]) => Promise<unknown> };
  now?: () => number;
  log?: (line: string) => void;
  limits?: { sendTimeoutMs?: number; sendDeadlineMs?: number; passDeadlineMs?: number };
}
type DispatchResult = { ok: boolean; error?: string; errors?: string[]; results: { id: string; total: number; sent: number; failed: number; removed: number }[] };
interface PushModule {
  pushConfigured: (config: object, env: Record<string, string | undefined>) => boolean;
  verifyOrganizer: (config: object, token: string, deps: Deps) => Promise<{ ok: boolean; status?: number }>;
  dispatchDueAnnouncements: (config: object, env: Record<string, string | undefined>, deps: Deps) => Promise<DispatchResult>;
  createDispatchRunner: (config: object, env: Record<string, string | undefined>, deps: Deps) => () => Promise<DispatchResult>;
  buildPushPayload: (announcement: { id: string; title: string; body?: string | null; url?: string | null }) => string;
  isAllowedPushEndpoint: (endpoint: unknown) => boolean;
  pruneSubscriptions: (config: object, env: Record<string, string | undefined>, deps: Deps) => Promise<{ ok: boolean; removed?: number; remaining?: number | null }>;
}

const template = readFileSync(new URL("../express-server.mjs", import.meta.url), "utf8");
const start = template.indexOf("// ---APP_PUSH_START---");
const end = template.indexOf("// ---APP_PUSH_END---");
// eslint-disable-next-line @typescript-eslint/no-implied-eval -- evaluates our own template source, not input
const mod = new Function(`${template.slice(start, end)}\nreturn { pushConfigured, verifyOrganizer, dispatchDueAnnouncements, pruneSubscriptions, createDispatchRunner, buildPushPayload, isAllowedPushEndpoint };`)() as PushModule;

const URL_ = "https://abcdefghijklmnopqrst.supabase.co";
const href = (input: string | URL | Request): string => (typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url);
const config = { url: URL_, anonKey: "sb_publishable_anon", pushPublicKey: "B" + "A".repeat(86), notifications: true };
const env = { APP_SUPABASE_SERVICE_KEY: "sb_secret_service", VAPID_PRIVATE_KEY: "p".repeat(43), VAPID_SUBJECT: "mailto:team@fest.test" };

function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
}

/** A fake festival project: two announcements due, one scheduled; three subscriptions. */
function fakeProject() {
  const announcements = [
    { id: "a1", title: "Doors open", body: "Now", url: "/", publish_at: "2026-11-27T17:00:00Z", sent_at: null as string | null },
    { id: "a2", title: "Later", body: null, url: null, publish_at: "2099-01-01T00:00:00Z", sent_at: null as string | null },
  ];
  const subscriptions = [
    { id: "s1", endpoint: "https://fcm.googleapis.com/fcm/send/ok", p256dh: "p", auth: "a", failed_count: 0 },
    { id: "s2", endpoint: "https://updates.push.services.mozilla.com/wpush/v2/gone", p256dh: "p", auth: "a", failed_count: 0 },
    { id: "s3", endpoint: "https://web.push.apple.com/flaky", p256dh: "p", auth: "a", failed_count: 1 },
  ];
  const calls: { method: string; url: string; body?: string; headers: Record<string, string> }[] = [];
  const fetchFn = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = href(input);
    const method = init?.method ?? "GET";
    const headers = (init?.headers ?? {}) as Record<string, string>;
    const body = typeof init?.body === "string" ? init.body : undefined;
    calls.push({ method, url, body, headers });
    if (url.includes("/rest/v1/rpc/is_app_organizer")) {
      if (headers.Authorization === "Bearer organizer") return json(true);
      if (headers.Authorization === "Bearer attendee") return json(false);
      return json({ message: "JWT expired" }, 401);
    }
    if (url.includes("/rest/v1/announcements")) {
      if (method === "PATCH") {
        const id = /id=eq\.([^&]+)/.exec(url)?.[1];
        const row = announcements.find((a) => a.id === id && a.sent_at === null);
        if (!row) return json([]);
        row.sent_at = (JSON.parse(body ?? "{}") as { sent_at: string }).sent_at;
        return json([row]);
      }
      const nowParam = decodeURIComponent(/publish_at=lte\.([^&]+)/.exec(url)?.[1] ?? "");
      return json(announcements.filter((a) => a.sent_at === null && a.publish_at <= nowParam));
    }
    if (url.includes("/rest/v1/announcement_deliveries")) return new Response(null, { status: 201 });
    if (url.includes("/rest/v1/push_subscriptions")) {
      if (method === "DELETE") {
        const id = /id=eq\.([^&]+)/.exec(url)?.[1];
        if (id) {
          const i = subscriptions.findIndex((s) => s.id === id);
          if (i >= 0) subscriptions.splice(i, 1);
          return new Response(null, { status: 204 });
        }
        const stale = subscriptions.filter((s) => s.failed_count >= 2);
        for (const s of stale) subscriptions.splice(subscriptions.indexOf(s), 1);
        return json(stale.map((s) => ({ id: s.id })));
      }
      if (method === "PATCH") {
        const id = /id=eq\.([^&]+)/.exec(url)?.[1];
        const row = subscriptions.find((s) => s.id === id);
        if (row) row.failed_count = (JSON.parse(body ?? "{}") as { failed_count: number }).failed_count;
        return new Response(null, { status: 204 });
      }
      if (headers.Prefer === "count=exact") return json([], 206, { "content-range": `0-0/${String(subscriptions.length)}` });
      return json(subscriptions, 200);
    }
    return json({ message: "not found" }, 404);
  }) as unknown as typeof fetch;
  const sendNotification = vi.fn(async (subscription: { endpoint: string }) => {
    if (subscription.endpoint.endsWith("/gone")) throw Object.assign(new Error("gone"), { statusCode: 410 });
    if (subscription.endpoint.endsWith("/flaky")) throw Object.assign(new Error("rejected"), { statusCode: 403 });
    return { statusCode: 201 };
  });
  return { announcements, subscriptions, calls, deps: { fetch: fetchFn, webpush: { sendNotification }, now: () => Date.parse("2026-11-27T18:00:00Z") } as Deps, sendNotification };
}

describe("pushConfigured", () => {
  it("needs the plugin, the public settings and both secrets", () => {
    expect(mod.pushConfigured(config, env)).toBe(true);
    expect(mod.pushConfigured({ ...config, notifications: false }, env)).toBe(false);
    expect(mod.pushConfigured({ ...config, pushPublicKey: "" }, env)).toBe(false);
    expect(mod.pushConfigured(config, { ...env, VAPID_PRIVATE_KEY: "" })).toBe(false);
    expect(mod.pushConfigured(config, { ...env, APP_SUPABASE_SERVICE_KEY: undefined })).toBe(false);
    expect(mod.pushConfigured({}, env)).toBe(false);
  });
});

describe("verifyOrganizer", () => {
  it("accepts only a token the festival project says belongs to an organizer", async () => {
    const { deps } = fakeProject();
    await expect(mod.verifyOrganizer(config, "organizer", deps)).resolves.toEqual({ ok: true });
    await expect(mod.verifyOrganizer(config, "attendee", deps)).resolves.toEqual({ ok: false, status: 403 });
    await expect(mod.verifyOrganizer(config, "expired", deps)).resolves.toEqual({ ok: false, status: 401 });
    await expect(mod.verifyOrganizer(config, "", deps)).resolves.toEqual({ ok: false, status: 401 });
  });

  it("reports the project as unreachable instead of forbidding", async () => {
    const deps = { fetch: vi.fn(async () => { throw new TypeError("fetch failed"); }) as unknown as typeof fetch, webpush: { sendNotification: vi.fn() } };
    await expect(mod.verifyOrganizer(config, "organizer", deps)).resolves.toEqual({ ok: false, status: 503 });
  });
});

describe("dispatchDueAnnouncements", () => {
  it("claims each due announcement, pushes it to every subscription, drops dead endpoints and logs the delivery", async () => {
    const project = fakeProject();
    const result = await mod.dispatchDueAnnouncements(config, env, project.deps);
    expect(result.ok).toBe(true);
    expect(result.results).toEqual([{ id: "a1", title: "Doors open", total: 3, sent: 1, failed: 2, removed: 1 }]);
    // The scheduled one is untouched; the due one is marked sent before the fan-out.
    expect(project.announcements.find((a) => a.id === "a2")?.sent_at).toBeNull();
    expect(project.announcements.find((a) => a.id === "a1")?.sent_at).toBe("2026-11-27T18:00:00.000Z");
    // 410 → row removed; 403 (push service refused) → failed_count bumped; success → untouched.
    expect(project.subscriptions.map((s) => [s.id, s.failed_count])).toEqual([["s1", 0], ["s3", 2]]);
    // Every send carries the site's VAPID details and the announcement payload.
    const [subscription, payload, options] = project.sendNotification.mock.calls[0] as unknown as [unknown, string, { vapidDetails: { publicKey: string; privateKey: string; subject: string }; TTL: number; timeout: number }];
    expect(subscription).toEqual({ endpoint: "https://fcm.googleapis.com/fcm/send/ok", keys: { p256dh: "p", auth: "a" } });
    expect(JSON.parse(payload)).toEqual({ id: "a1", title: "Doors open", body: "Now", url: "/" });
    expect(options.vapidDetails).toEqual({ subject: "mailto:team@fest.test", publicKey: config.pushPublicKey, privateKey: env.VAPID_PRIVATE_KEY });
    expect(options.TTL).toBeGreaterThan(0);
    // web-push gets a socket timeout on every send.
    expect(options.timeout).toBe(10000);
    // Delivery log written with the service key, never the anon key.
    const log = project.calls.find((c) => c.url.includes("/announcement_deliveries"));
    expect(log?.headers.Authorization).toBe("Bearer sb_secret_service");
    expect(JSON.parse(log?.body ?? "{}")).toMatchObject({ announcement_id: "a1", sent: 1, failed: 2 });
  });

  it("sends nothing twice: a second pass finds no unsent due announcement", async () => {
    const project = fakeProject();
    await mod.dispatchDueAnnouncements(config, env, project.deps);
    project.sendNotification.mockClear();
    const again = await mod.dispatchDueAnnouncements(config, env, project.deps);
    expect(again).toEqual({ ok: true, results: [] });
    expect(project.sendNotification).not.toHaveBeenCalled();
  });

  it("skips an announcement another instance claimed first", async () => {
    const project = fakeProject();
    const a1 = project.announcements[0];
    if (a1) a1.sent_at = "2026-11-27T17:59:00Z";
    // The list still returns it (race), but the claim finds sent_at already set.
    const originalFetch = project.deps.fetch;
    project.deps.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      if (href(input).includes("/rest/v1/announcements") && (init?.method ?? "GET") === "GET") return json([{ id: "a1", title: "Doors open", body: "Now", url: "/", publish_at: "2026-11-27T17:00:00Z" }]);
      return originalFetch(input, init);
    }) as typeof fetch;
    const result = await mod.dispatchDueAnnouncements(config, env, project.deps);
    expect(result).toEqual({ ok: true, results: [] });
    expect(project.sendNotification).not.toHaveBeenCalled();
  });

  it("fails cleanly when the project cannot be read", async () => {
    const deps = { fetch: vi.fn(async () => json({ message: "permission denied" }, 403)) as unknown as typeof fetch, webpush: { sendNotification: vi.fn() } };
    await expect(mod.dispatchDueAnnouncements(config, env, deps)).resolves.toEqual({ ok: false, error: "announcements_http_403", results: [] });
  });
});

describe("push hardening (SEC-APP-1 / SEC-APP-4 / DEAD-HYG-6)", () => {
  const errorFor = (statusCode?: number) => Object.assign(new Error("push failed"), statusCode === undefined ? {} : { statusCode });

  it("allows only the browsers' push services", () => {
    for (const ok of [
      "https://fcm.googleapis.com/fcm/send/abc",
      "https://updates.push.services.mozilla.com/wpush/v2/abc",
      "https://web.push.apple.com/QH0x",
      "https://wns2-by3p.notify.windows.com/w/?token=abc",
      "https://fcm.googleapis.com:443/wp/abc",
    ]) expect(mod.isAllowedPushEndpoint(ok)).toBe(true);
    for (const bad of [
      "https://push.example/a",
      "http://fcm.googleapis.com/fcm/send/abc",
      "https://fcm.googleapis.com.evil.test/x",
      "https://fcm.googleapis.com@evil.test/x",
      "https://evilpush.apple.com/x",
      "https://web.push.apple.com:8443/x",
      "https://169.254.169.254/latest/meta-data/",
      "https://fcm.googleapis.com",
      "https://fcm.googleapis.com/" + "a".repeat(1100),
      null,
    ]) expect(mod.isAllowedPushEndpoint(bad)).toBe(false);
  });

  it("never contacts a stored endpoint outside the list: it is deleted unsent", async () => {
    const project = fakeProject();
    project.subscriptions.push({ id: "s4", endpoint: "https://169.254.169.254/latest", p256dh: "p", auth: "a", failed_count: 0 });
    const result = await mod.dispatchDueAnnouncements(config, env, project.deps);
    expect(result.results[0]).toMatchObject({ total: 4, sent: 1, removed: 2 });
    expect(project.sendNotification.mock.calls.map((c) => (c[0] as { endpoint: string }).endpoint)).not.toContain("https://169.254.169.254/latest");
    expect(project.subscriptions.map((s) => s.id)).not.toContain("s4");
  });

  it("counts only a push service rejecting the message; timeouts, network errors, 429 and 5xx never count", async () => {
    const project = fakeProject();
    project.subscriptions.splice(0, project.subscriptions.length);
    const outcomes: Record<string, Error | null> = {
      ok: null, s500: errorFor(500), s503: errorFor(503), s429: errorFor(429), net: errorFor(), timeout: Object.assign(new Error("Socket timeout"), { name: "TimeoutError" }),
      s400: errorFor(400), s401: errorFor(401), s403: errorFor(403), s413: errorFor(413), s404: errorFor(404), s410: errorFor(410),
    };
    for (const id of Object.keys(outcomes)) project.subscriptions.push({ id, endpoint: "https://fcm.googleapis.com/fcm/send/" + id, p256dh: "p", auth: "a", failed_count: 0 });
    project.sendNotification.mockImplementation(async (subscription: { endpoint: string }) => {
      const error = outcomes[subscription.endpoint.split("/").pop() ?? ""];
      if (error) throw error;
      return { statusCode: 201 };
    });
    const result = await mod.dispatchDueAnnouncements(config, env, project.deps);
    expect(result.results[0]).toMatchObject({ total: 12, sent: 1, failed: 11, removed: 2 });
    expect(Object.fromEntries(project.subscriptions.map((s) => [s.id, s.failed_count]))).toEqual({
      ok: 0, s500: 0, s503: 0, s429: 0, net: 0, timeout: 0, s400: 1, s401: 1, s403: 1, s413: 1,
    });
  });

  it("a send that never answers is abandoned at its deadline; the pass finishes and the rest are sent", async () => {
    const project = fakeProject();
    project.sendNotification.mockImplementation(async (subscription: { endpoint: string }) => {
      if (subscription.endpoint.endsWith("/flaky")) return new Promise(() => undefined);
      if (subscription.endpoint.endsWith("/gone")) throw errorFor(410);
      return { statusCode: 201 };
    });
    project.deps.limits = { sendTimeoutMs: 5, sendDeadlineMs: 20 };
    const result = await mod.dispatchDueAnnouncements(config, env, project.deps);
    expect(result.results[0]).toMatchObject({ total: 3, sent: 1, failed: 2, removed: 1 });
    // A timeout is our side's problem, not the phone's: failed_count stays where it was.
    expect(project.subscriptions.find((s) => s.id === "s3")?.failed_count).toBe(1);
  });

  it("cuts an oversized message by bytes, never splitting a character", () => {
    const body = "é🎉".repeat(2000); // 6 bytes per pair → 12 KB of UTF-8
    const payload = mod.buildPushPayload({ id: "a1", title: "Doors open", body, url: "/schedule" });
    expect(Buffer.byteLength(payload, "utf8")).toBeLessThanOrEqual(3000);
    const message = JSON.parse(payload) as { id: string; title: string; body: string; url: string };
    expect(message).toMatchObject({ id: "a1", title: "Doors open", url: "/schedule" });
    expect(message.body.endsWith("…")).toBe(true);
    expect(body.startsWith(message.body.slice(0, -1))).toBe(true);
    expect(Buffer.from(message.body, "utf8").toString("utf8")).toBe(message.body); // no lone surrogate
    expect(Buffer.byteLength(payload, "utf8")).toBeGreaterThan(2980);
    // Small messages travel untouched; a link that cannot fit falls back to the app.
    expect(JSON.parse(mod.buildPushPayload({ id: "a2", title: "T", body: null, url: null }))).toEqual({ id: "a2", title: "T", body: "", url: "/" });
    const longLink = JSON.parse(mod.buildPushPayload({ id: "a3", title: "T", body: "Hi", url: "https://fest.test/" + "ü".repeat(2000) })) as { url: string; body: string };
    expect(longLink.url).toBe("/");
  });

  it("sends the cut message to the phones", async () => {
    const project = fakeProject();
    const a1 = project.announcements[0];
    if (a1) a1.body = "x".repeat(4000);
    await mod.dispatchDueAnnouncements(config, env, project.deps);
    const payload = (project.sendNotification.mock.calls[0] as unknown as [unknown, string])[1];
    expect(Buffer.byteLength(payload, "utf8")).toBeLessThanOrEqual(3000);
  });

  it("a hanging pass settles at the pass deadline, logs once, and later passes still run", async () => {
    const project = fakeProject();
    let hang = true;
    const realFetch = project.deps.fetch;
    project.deps.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      if (hang) return new Promise<Response>(() => undefined);
      return realFetch(input, init);
    }) as typeof fetch;
    const lines: string[] = [];
    const runner = mod.createDispatchRunner(config, env, { ...project.deps, limits: { passDeadlineMs: 20 }, log: (line) => lines.push(line) });
    const first = runner();
    // A second caller while the pass runs shares it.
    expect(runner()).toBe(first);
    await expect(first).resolves.toEqual({ ok: false, error: "pass_deadline", results: [] });
    expect(lines).toEqual(["[push] announcement dispatch failed: pass_deadline"]);

    hang = false;
    const second = await runner();
    expect(second.ok).toBe(true);
    expect(second.results.map((r) => r.id)).toEqual(["a1"]);
    expect(lines).toHaveLength(1);
  });

  it("logs a failing pass (bad service key, 5xx) once per interval, without keys, tokens or endpoints", async () => {
    let now = Date.parse("2026-11-27T18:00:00Z");
    const fetchFn = vi.fn(async () => json({ message: "Invalid API key" }, 401)) as unknown as typeof fetch;
    const lines: string[] = [];
    const runner = mod.createDispatchRunner(config, env, { fetch: fetchFn, webpush: { sendNotification: vi.fn() }, now: () => now, log: (line) => lines.push(line) });
    await expect(runner()).resolves.toEqual({ ok: false, error: "announcements_http_401", results: [] });
    await runner();
    await runner();
    expect(lines).toEqual(["[push] announcement dispatch failed: announcements_http_401"]);
    now += 10 * 60 * 1000;
    await runner();
    expect(lines).toEqual([
      "[push] announcement dispatch failed: announcements_http_401",
      "[push] announcement dispatch failed: announcements_http_401 (+2 failing passes not logged)",
    ]);
    for (const line of lines) {
      expect(line).not.toContain(env.APP_SUPABASE_SERVICE_KEY);
      expect(line).not.toContain(env.VAPID_PRIVATE_KEY);
      expect(line).not.toContain("supabase.co");
    }
  });

  it("reports a pass whose sends could not load the subscriptions or write the delivery log", async () => {
    const project = fakeProject();
    const realFetch = project.deps.fetch;
    project.deps.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = href(input);
      if (url.includes("/rest/v1/push_subscriptions")) return json({ message: "boom" }, 503);
      if (url.includes("/announcement_deliveries")) return json({ message: "boom" }, 500);
      return realFetch(input, init);
    }) as typeof fetch;
    const lines: string[] = [];
    const result = await mod.createDispatchRunner(config, env, { ...project.deps, log: (line) => lines.push(line) })();
    expect(result).toMatchObject({ ok: true, errors: ["subscriptions_http_503", "delivery_log_http_500"] });
    expect(lines).toEqual(["[push] announcement dispatch failed: subscriptions_http_503, delivery_log_http_500"]);
  });

  it("a clean pass logs nothing", async () => {
    const project = fakeProject();
    const lines: string[] = [];
    const result = await mod.createDispatchRunner(config, env, { ...project.deps, log: (line) => lines.push(line) })();
    expect(result.ok).toBe(true);
    expect(result.errors).toBeUndefined();
    expect(lines).toEqual([]);
  });
});

describe("pruneSubscriptions", () => {
  it("removes subscriptions that failed twice and reports what is left", async () => {
    const project = fakeProject();
    const s3 = project.subscriptions.find((s) => s.id === "s3");
    if (s3) s3.failed_count = 2;
    await expect(mod.pruneSubscriptions(config, env, project.deps)).resolves.toEqual({ ok: true, removed: 1, remaining: 2 });
    expect(project.subscriptions.map((s) => s.id)).toEqual(["s1", "s2"]);
  });
});
