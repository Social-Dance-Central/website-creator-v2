// @vitest-environment node
/**
 * Behaviour of the published app's push fan-out (Notifications plugin). The
 * functions are lifted verbatim out of express-server.mjs (between its APP_PUSH
 * markers) and run with a mocked fetch and web-push, so these tests exercise the
 * exact code every exported server.js ships.
 */
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

interface Deps { fetch: typeof fetch; webpush: { sendNotification: (...args: unknown[]) => Promise<unknown> }; now?: () => number }
interface PushModule {
  pushConfigured: (config: object, env: Record<string, string | undefined>) => boolean;
  verifyOrganizer: (config: object, token: string, deps: Deps) => Promise<{ ok: boolean; status?: number }>;
  dispatchDueAnnouncements: (config: object, env: Record<string, string | undefined>, deps: Deps) => Promise<{ ok: boolean; error?: string; results: { id: string; total: number; sent: number; failed: number; removed: number }[] }>;
  pruneSubscriptions: (config: object, env: Record<string, string | undefined>, deps: Deps) => Promise<{ ok: boolean; removed?: number; remaining?: number | null }>;
}

const template = readFileSync(new URL("../express-server.mjs", import.meta.url), "utf8");
const start = template.indexOf("// ---APP_PUSH_START---");
const end = template.indexOf("// ---APP_PUSH_END---");
// eslint-disable-next-line @typescript-eslint/no-implied-eval -- evaluates our own template source, not input
const mod = new Function(`${template.slice(start, end)}\nreturn { pushConfigured, verifyOrganizer, dispatchDueAnnouncements, pruneSubscriptions };`)() as PushModule;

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
    { id: "s1", endpoint: "https://push.example/ok", p256dh: "p", auth: "a", failed_count: 0 },
    { id: "s2", endpoint: "https://push.example/gone", p256dh: "p", auth: "a", failed_count: 0 },
    { id: "s3", endpoint: "https://push.example/flaky", p256dh: "p", auth: "a", failed_count: 1 },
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
    if (subscription.endpoint.endsWith("/flaky")) throw Object.assign(new Error("boom"), { statusCode: 500 });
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
    // 410 → row removed; 500 → failed_count bumped; success → untouched.
    expect(project.subscriptions.map((s) => [s.id, s.failed_count])).toEqual([["s1", 0], ["s3", 2]]);
    // Every send carries the site's VAPID details and the announcement payload.
    const [subscription, payload, options] = project.sendNotification.mock.calls[0] as unknown as [unknown, string, { vapidDetails: { publicKey: string; privateKey: string; subject: string }; TTL: number }];
    expect(subscription).toEqual({ endpoint: "https://push.example/ok", keys: { p256dh: "p", auth: "a" } });
    expect(JSON.parse(payload)).toEqual({ id: "a1", title: "Doors open", body: "Now", url: "/" });
    expect(options.vapidDetails).toEqual({ subject: "mailto:team@fest.test", publicKey: config.pushPublicKey, privateKey: env.VAPID_PRIVATE_KEY });
    expect(options.TTL).toBeGreaterThan(0);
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
    await expect(mod.dispatchDueAnnouncements(config, env, deps)).resolves.toEqual({ ok: false, error: "http_403", results: [] });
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
