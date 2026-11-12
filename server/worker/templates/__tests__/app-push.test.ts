// @vitest-environment node
/**
 * Behaviour of the published app's push fan-out (Notifications plugin). The
 * functions are lifted verbatim out of the assembled server.js (between its APP_PUSH
 * markers) and run with a mocked fetch and web-push, so these tests exercise the
 * exact code every exported server.js ships.
 */
import { describe, expect, it, vi } from "vitest";
import { EXPRESS_SERVER_TEMPLATE } from "../scaffold.js";

interface Deps {
  fetch: typeof fetch;
  webpush: { sendNotification: (...args: unknown[]) => Promise<unknown> };
  now?: () => number;
  log?: (line: string) => void;
  limits?: { sendTimeoutMs?: number; sendDeadlineMs?: number; passDeadlineMs?: number };
  reminders?: ReminderPlan;
}
interface ReminderEntry { key: string; at: number; title: string; body: string; url: string }
interface ReminderPlan { leadMinutes: number; sessions: ReminderEntry[] }
type ReminderResult = { ok: boolean; error?: string; errors?: string[]; sessions: number; claimed: number; sent: number; failed: number; removed: number };
type DispatchResult = { ok: boolean; error?: string; errors?: string[]; results: { id: string; total: number; sent: number; failed: number; removed: number }[]; reminders?: { sessions: number; claimed: number; sent: number; failed: number; removed: number } };
interface PushModule {
  pushConfigured: (config: object, env: Record<string, string | undefined>) => boolean;
  verifyOrganizer: (config: object, token: string, deps: Deps) => Promise<{ ok: boolean; status?: number }>;
  dispatchDueAnnouncements: (config: object, env: Record<string, string | undefined>, deps: Deps) => Promise<DispatchResult>;
  createDispatchRunner: (config: object, env: Record<string, string | undefined>, deps: Deps) => () => Promise<DispatchResult>;
  buildPushPayload: (announcement: { id: string; title: string; body?: string | null; url?: string | null }) => string;
  isAllowedPushEndpoint: (endpoint: unknown) => boolean;
  pruneSubscriptions: (config: object, env: Record<string, string | undefined>, deps: Deps) => Promise<{ ok: boolean; removed?: number; remaining?: number | null }>;
  dispatchDueReminders: (config: object, env: Record<string, string | undefined>, deps: Deps) => Promise<ReminderResult>;
  dueReminderSessions: (plan: ReminderPlan | undefined, now: number) => ReminderEntry[];
  buildReminderPayload: (session: ReminderEntry) => string;
}

// Cut from the assembled server.js: the block spans ../server/push.mjs (both parts) and
// ../server/reminders.mjs, which ships between them.
const template = EXPRESS_SERVER_TEMPLATE;
const start = template.indexOf("// ---APP_PUSH_START---");
const end = template.indexOf("// ---APP_PUSH_END---");
// pushCall reads bodies with the program's one capped reader (../server/core.mjs), lifted verbatim too.
const readCapped = template.slice(template.indexOf("// ---READ_CAPPED_START---"), template.indexOf("// ---READ_CAPPED_END---"));
// eslint-disable-next-line @typescript-eslint/no-implied-eval -- evaluates our own template source, not input
const mod = new Function(`${readCapped}\n${template.slice(start, end)}\nreturn { pushConfigured, verifyOrganizer, dispatchDueAnnouncements, pruneSubscriptions, createDispatchRunner, buildPushPayload, isAllowedPushEndpoint, dispatchDueReminders, dueReminderSessions, buildReminderPayload };`)() as PushModule;

const URL_ = "https://abcdefghijklmnopqrst.supabase.co";
const href = (input: string | URL | Request): string => (typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url);
const config = { url: URL_, anonKey: "sb_publishable_anon", pushPublicKey: "B" + "A".repeat(86), notifications: true };
const env = { APP_SUPABASE_SERVICE_KEY: "sb_secret_service", VAPID_PRIVATE_KEY: "p".repeat(43), VAPID_SUBJECT: "mailto:team@fest.test" };

/** A push_subscriptions row as the fake project stores it (push_public_key: schema 9; absent = unknown). */
interface SubscriptionRow { id: string; endpoint: string; p256dh: string; auth: string; failed_count: number; push_public_key?: string | null }
/** The push key the site regenerated away from. */
const OLD_KEY = "B" + "Z".repeat(86);

function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
}

/** A fake festival project: two announcements due, one scheduled; three subscriptions. */
function fakeProject() {
  const announcements = [
    { id: "a1", title: "Doors open", body: "Now", url: "/", publish_at: "2026-11-27T17:00:00Z", sent_at: null as string | null },
    { id: "a2", title: "Later", body: null, url: null, publish_at: "2099-01-01T00:00:00Z", sent_at: null as string | null },
  ];
  const subscriptions: SubscriptionRow[] = [
    { id: "s1", endpoint: "https://fcm.googleapis.com/fcm/send/ok", p256dh: "p", auth: "a", failed_count: 0 },
    { id: "s2", endpoint: "https://updates.push.services.mozilla.com/wpush/v2/gone", p256dh: "p", auth: "a", failed_count: 0 },
    { id: "s3", endpoint: "https://web.push.apple.com/flaky", p256dh: "p", auth: "a", failed_count: 1 },
  ];
  const calls: { method: string; url: string; body?: string; headers: Record<string, string> }[] = [];
  /** A house's key → its members' subscription ids. */
  const teamMembers = new Map<string, string[]>([["fuego", ["s1"]]]);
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
        const next = (JSON.parse(body ?? "{}") as { sent_at: string | null }).sent_at;
        if (next === null) {
          // Giving a claim back: only where it still holds this server's claim.
          const claimedAt = decodeURIComponent(/sent_at=eq\.([^&]+)/.exec(url)?.[1] ?? "");
          const claimed = announcements.find((a) => a.id === id && a.sent_at === claimedAt);
          if (claimed) claimed.sent_at = null;
          return new Response(null, { status: 204 });
        }
        const row = announcements.find((a) => a.id === id && a.sent_at === null);
        if (!row) return json([]);
        row.sent_at = next;
        return json([row]);
      }
      const nowParam = decodeURIComponent(/publish_at=lte\.([^&]+)/.exec(url)?.[1] ?? "");
      return json(announcements.filter((a) => a.sent_at === null && a.publish_at <= nowParam));
    }
    if (url.includes("/rest/v1/announcement_deliveries")) return new Response(null, { status: 201 });
    if (url.includes("/rest/v1/rpc/team_push_subscriptions")) {
      // Schema 25: the house's members are the subscriptions in `teamMembers` for its keys.
      const keys = (JSON.parse(body ?? "{}") as { p_keys?: string[] }).p_keys ?? [];
      return json(subscriptions.filter((s) => keys.some((k) => teamMembers.get(k)?.includes(s.id))));
    }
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
    if (subscription.endpoint.endsWith("/flaky")) throw Object.assign(new Error("rejected"), { statusCode: 400 });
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
    // 410 → row removed; 400 (push service refused this message) → failed_count bumped; success → untouched.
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

  it("reads the type (schema 10) and pushes it for a schedule change or an urgent announcement; info adds nothing", async () => {
    const project = fakeProject();
    const a1 = project.announcements[0] as Record<string, unknown>;
    a1.kind = "urgent";
    project.announcements.push({ id: "a3", title: "Lunch", body: null, url: null, publish_at: "2026-11-27T17:30:00Z", sent_at: null, kind: "info" } as never);
    await mod.dispatchDueAnnouncements(config, env, project.deps);
    expect(project.calls[0]?.url).toContain("/rest/v1/announcements?select=id,title,body,url,publish_at,kind,team,team_color,team_keys,team_only&sent_at=is.null&publish_at=lte.");
    const payloads = project.sendNotification.mock.calls.map((c) => JSON.parse((c as unknown as [unknown, string])[1]) as Record<string, unknown>);
    expect(payloads.filter((p) => p.id === "a1").every((p) => p.kind === "urgent")).toBe(true);
    expect(payloads.filter((p) => p.id === "a3").every((p) => !("kind" in p))).toBe(true);
    expect(JSON.parse(mod.buildPushPayload({ id: "a4", title: "T", kind: "schedule" } as never))).toEqual({ id: "a4", title: "T", body: "", url: "/", kind: "schedule" });
    expect(JSON.parse(mod.buildPushPayload({ id: "a5", title: "T", kind: "party" } as never))).toEqual({ id: "a5", title: "T", body: "", url: "/" });
  });

  it("a house announcement (schema 25) carries its house's name and colour; one for the house only goes to its members' phones", async () => {
    const project = fakeProject();
    Object.assign(project.announcements[0] as Record<string, unknown>, { kind: "team", team: " Casa Fuego ", team_color: "#E5484D", team_keys: ["fuego", "casa fuego"], team_only: true });
    project.announcements.push({ id: "a3", title: "Fuego lead", body: null, url: null, publish_at: "2026-11-27T17:30:00Z", sent_at: null, kind: "team", team: "Casa Fuego", team_color: null, team_keys: ["fuego"], team_only: false } as never);
    const result = await mod.dispatchDueAnnouncements(config, env, project.deps);
    // Only this house: Fuego's one member phone, through the service-role function.
    expect(result.results[0]).toMatchObject({ id: "a1", total: 1, sent: 1, failed: 0 });
    const rpc = project.calls.find((c) => c.url.includes("/rest/v1/rpc/team_push_subscriptions"));
    expect(rpc?.method).toBe("POST");
    expect(JSON.parse(rpc?.body ?? "{}")).toEqual({ p_keys: ["fuego", "casa fuego"] });
    // To everyone: every phone, named after the house.
    expect(result.results[1]).toMatchObject({ id: "a3", total: 3 });
    const payloads = project.sendNotification.mock.calls.map((c) => JSON.parse((c as unknown as [unknown, string])[1]) as Record<string, unknown>);
    expect(payloads.filter((p) => p.id === "a1")).toEqual([{ id: "a1", title: "Doors open", body: "Now", url: "/", kind: "team", team: "Casa Fuego", color: "#E5484D" }]);
    expect(payloads.filter((p) => p.id === "a3").every((p) => p.kind === "team" && p.team === "Casa Fuego" && !("color" in p))).toBe(true);
    // A house announcement without its house goes untyped; no keys for the house only = nobody.
    expect(JSON.parse(mod.buildPushPayload({ id: "a4", title: "T", kind: "team", team: " " } as never))).toEqual({ id: "a4", title: "T", body: "", url: "/" });
  });

  it("a house-only announcement waits for the next pass when its members can't be read", async () => {
    const project = fakeProject();
    Object.assign(project.announcements[0] as Record<string, unknown>, { kind: "team", team: "Fuego", team_keys: ["fuego"], team_only: true });
    const originalFetch = project.deps.fetch;
    project.deps.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      if (href(input).includes("/rpc/team_push_subscriptions")) return json({ code: "PGRST202" }, 404);
      return originalFetch(input, init);
    }) as typeof fetch;
    const result = await mod.dispatchDueAnnouncements(config, env, project.deps);
    expect(result).toEqual({ ok: true, results: [], errors: ["subscriptions_http_404"] });
    expect(project.announcements[0]?.sent_at).toBeNull();
    expect(project.sendNotification).not.toHaveBeenCalled();
  });

  it("reads a schema-10 project without the house columns", async () => {
    const project = fakeProject();
    const originalFetch = project.deps.fetch;
    project.deps.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      if (href(input).includes("/rest/v1/announcements?select=") && href(input).includes(",team")) return json({ code: "42703", message: "column announcements.team does not exist" }, 400);
      return originalFetch(input, init);
    }) as typeof fetch;
    const result = await mod.dispatchDueAnnouncements(config, env, project.deps);
    expect(result.results).toEqual([{ id: "a1", title: "Doors open", total: 3, sent: 1, failed: 2, removed: 1 }]);
    expect(project.calls[0]?.url).toContain("select=id,title,body,url,publish_at,kind&sent_at=is.null");
  });

  it("keeps sending, untyped, from a festival project still at schema 9 (no kind column)", async () => {
    const project = fakeProject();
    const originalFetch = project.deps.fetch;
    project.deps.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      if (href(input).includes("/rest/v1/announcements?select=") && href(input).includes(",kind")) return json({ code: "42703", message: "column announcements.kind does not exist" }, 400);
      return originalFetch(input, init);
    }) as typeof fetch;
    const result = await mod.dispatchDueAnnouncements(config, env, project.deps);
    expect(result.results).toEqual([{ id: "a1", title: "Doors open", total: 3, sent: 1, failed: 2, removed: 1 }]);
    expect(project.calls[0]?.url).toContain("select=id,title,body,url,publish_at&sent_at=is.null");
    // Any other refusal is still a failed pass.
    const other = { fetch: vi.fn(async () => json({ code: "PGRST100" }, 400)) as unknown as typeof fetch, webpush: { sendNotification: vi.fn() } };
    await expect(mod.dispatchDueAnnouncements(config, env, other)).resolves.toMatchObject({ ok: false, error: "announcements_http_400" });
    expect(other.fetch).toHaveBeenCalledTimes(1);
  });
});

describe("push hardening", () => {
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

  it("counts only a push service rejecting the message (400/413); timeouts, network errors, 429, 5xx and refused VAPID credentials (401/403) never count", async () => {
    const project = fakeProject();
    project.subscriptions.splice(0, project.subscriptions.length);
    const outcomes: Record<string, Error | null> = {
      ok: null, s500: errorFor(500), s503: errorFor(503), s429: errorFor(429), net: errorFor(), timeout: Object.assign(new Error("Socket timeout"), { name: "TimeoutError" }),
      s400: errorFor(400), s401: errorFor(401), s403: errorFor(403), s413: errorFor(413), s404: errorFor(404), s410: errorFor(410),
    };
    // Made with the site's current push key: a refusal is about our credentials, not the phone.
    for (const id of Object.keys(outcomes)) project.subscriptions.push({ id, endpoint: "https://fcm.googleapis.com/fcm/send/" + id, p256dh: "p", auth: "a", failed_count: 0, push_public_key: config.pushPublicKey });
    project.sendNotification.mockImplementation(async (subscription: { endpoint: string }) => {
      const error = outcomes[subscription.endpoint.split("/").pop() ?? ""];
      if (error) throw error;
      return { statusCode: 201 };
    });
    const result = await mod.dispatchDueAnnouncements(config, env, project.deps);
    expect(result.results[0]).toMatchObject({ total: 12, sent: 1, failed: 11, removed: 2 });
    expect(Object.fromEntries(project.subscriptions.map((s) => [s.id, s.failed_count]))).toEqual({
      ok: 0, s500: 0, s503: 0, s429: 0, net: 0, timeout: 0, s400: 1, s401: 0, s403: 0, s413: 1,
    });
    // Refused credentials are reported for the pass, not blamed on the phones.
    expect(result.errors).toEqual(["push_auth_rejected"]);
  });

  /** A project with `count` subscriptions on one push service (made with `key`; undefined = unknown) and two due announcements. */
  function authFaultProject(count: number, status: 401 | 403, key: string | undefined = config.pushPublicKey) {
    const project = fakeProject();
    project.announcements.push({ id: "a3", title: "Second", body: "x", url: "/", publish_at: "2026-11-27T17:30:00Z", sent_at: null });
    project.subscriptions.splice(0, project.subscriptions.length);
    for (let i = 0; i < count; i += 1) project.subscriptions.push({ id: `p${String(i)}`, endpoint: `https://web.push.apple.com/p${String(i)}`, p256dh: "p", auth: "a", failed_count: i % 2, ...(key ? { push_public_key: key } : {}) });
    project.sendNotification.mockImplementation(() => Promise.reject(errorFor(status)));
    return project;
  }

  it("a pass where the push services refuse our VAPID credentials (401/403) stops, counts no phone and logs one config error", async () => {
    const project = authFaultProject(40, 403);
    const lines: string[] = [];
    const runner = mod.createDispatchRunner(config, env, {
      ...project.deps,
      reminders: { leadMinutes: 10, sessions: [{ key: "sec/s1", at: Date.parse("2026-11-27T18:05:00Z"), title: "t", body: "b", url: "/schedule" }] },
      log: (line) => lines.push(line),
    });
    const result = await runner();
    // Stopped after a handful of refusals (≤ the in-flight window), not 40 sends.
    expect(project.sendNotification.mock.calls.length).toBeLessThan(40);
    expect(result.results).toEqual([{ id: "a1", title: "Doors open", total: 40, sent: 0, failed: 40, removed: 0 }]);
    expect(result.errors).toEqual(["push_auth_stopped"]);
    // No failed_count was touched: every phone keeps its count, so "Clean stale" removes no one.
    expect(project.calls.some((c) => c.url.includes("/push_subscriptions") && c.method === "PATCH")).toBe(false);
    expect(project.subscriptions.map((s) => s.failed_count)).toEqual(Array.from({ length: 40 }, (_, i) => i % 2));
    await expect(mod.pruneSubscriptions(config, env, project.deps)).resolves.toMatchObject({ ok: true, removed: 0, remaining: 40 });
    // The second due announcement stays unclaimed for a pass with working credentials; no reminder is claimed.
    expect(project.announcements.find((a) => a.id === "a3")?.sent_at).toBeNull();
    expect(project.calls.some((c) => c.url.includes("claim_session_reminders"))).toBe(false);
    // R3-H3: the announcement it was sending is given back (nobody got it), and no delivery is logged.
    expect(project.announcements.find((a) => a.id === "a1")?.sent_at).toBeNull();
    expect(project.calls.some((c) => c.url.includes("/announcement_deliveries"))).toBe(false);
    // One rate-limited line that names the configuration, never per phone.
    expect(lines).toEqual([expect.stringMatching(/^\[push\] announcement dispatch failed: push_auth_stopped \(push services refused this server's VAPID credentials/)]);
    await runner();
    expect(lines).toHaveLength(1);

    // The operator fixes VAPID_PRIVATE_KEY: the next pass sends both announcements to everyone.
    project.sendNotification.mockImplementation(async () => ({ statusCode: 201 }));
    const fixed = await runner();
    expect(fixed.results.map((r) => [r.id, r.sent])).toEqual([["a1", 40], ["a3", 40]]);
    expect(project.announcements.every((a) => a.id === "a2" || a.sent_at !== null)).toBe(true);
  });

  it("subscriptions left behind by a push-key regeneration are pruned and the pass goes on (R3-H3)", async () => {
    const project = fakeProject();
    project.announcements.push({ id: "a3", title: "Second", body: "x", url: "/", publish_at: "2026-11-27T17:30:00Z", sent_at: null });
    project.subscriptions.splice(0, project.subscriptions.length);
    // Oldest first (load order): 30 made with the OLD key, then 3 that re-subscribed with the current one.
    for (let i = 0; i < 30; i += 1) project.subscriptions.push({ id: `old${String(i)}`, endpoint: `https://fcm.googleapis.com/fcm/send/old${String(i)}`, p256dh: "p", auth: "a", failed_count: 0, push_public_key: OLD_KEY });
    for (let i = 0; i < 3; i += 1) project.subscriptions.push({ id: `new${String(i)}`, endpoint: `https://fcm.googleapis.com/fcm/send/new${String(i)}`, p256dh: "p", auth: "a", failed_count: 0, push_public_key: config.pushPublicKey });
    project.sendNotification.mockImplementation(async (subscription: { endpoint: string }) => {
      if (subscription.endpoint.includes("/old")) throw errorFor(403);
      return { statusCode: 201 };
    });
    const lines: string[] = [];
    const runner = mod.createDispatchRunner(config, env, {
      ...project.deps,
      reminders: { leadMinutes: 10, sessions: [{ key: "sec/s1", at: Date.parse("2026-11-27T18:05:00Z"), title: "t", body: "b", url: "/schedule" }] },
      log: (line) => lines.push(line),
    });
    const result = await runner();
    // Current-key subscriptions go first; every old-key one is deleted on its refusal; nothing stops.
    const first = project.sendNotification.mock.calls.slice(0, 3).map((c) => (c[0] as { endpoint: string }).endpoint.split("/").pop());
    expect(first).toEqual(["new0", "new1", "new2"]);
    expect(result.results).toEqual([
      { id: "a1", title: "Doors open", total: 33, sent: 3, failed: 30, removed: 30 },
      { id: "a3", title: "Second", total: 3, sent: 3, failed: 0, removed: 0 },
    ]);
    // No credentials error (the fake project has no reminder RPC: that step's 404 is the only code).
    expect(result.errors).toEqual(["reminder_claim_http_404"]);
    expect(lines).toEqual(["[push] announcement dispatch failed: reminder_claim_http_404"]);
    expect(project.subscriptions.map((s) => s.id)).toEqual(["new0", "new1", "new2"]);
    // Both announcements are delivered and logged; the reminder step still runs.
    expect(project.announcements.filter((a) => a.sent_at !== null).map((a) => a.id)).toEqual(["a1", "a3"]);
    expect(project.calls.filter((c) => c.url.includes("/announcement_deliveries"))).toHaveLength(2);
    expect(project.calls.some((c) => c.url.includes("claim_session_reminders"))).toBe(true);
  });

  it("an old subscription of unknown key is pruned only where its push service delivered in the same pass", async () => {
    const project = fakeProject();
    project.subscriptions.splice(0, project.subscriptions.length);
    // Stored before schema 9 (no key): Apple rows refused while Apple delivers to a re-subscribed phone;
    // FCM rows refused with no FCM delivery at all (could be our credentials on that service: kept).
    for (let i = 0; i < 20; i += 1) project.subscriptions.push({ id: `apple${String(i)}`, endpoint: `https://web.push.apple.com/apple${String(i)}`, p256dh: "p", auth: "a", failed_count: 0 });
    for (let i = 0; i < 5; i += 1) project.subscriptions.push({ id: `fcm${String(i)}`, endpoint: `https://fcm.googleapis.com/fcm/send/fcm${String(i)}`, p256dh: "p", auth: "a", failed_count: 0 });
    project.subscriptions.push({ id: "fresh", endpoint: "https://web.push.apple.com/fresh", p256dh: "p", auth: "a", failed_count: 0, push_public_key: config.pushPublicKey });
    project.sendNotification.mockImplementation(async (subscription: { endpoint: string }) => {
      if (!subscription.endpoint.endsWith("/fresh")) throw errorFor(403);
      return { statusCode: 201 };
    });
    const result = await mod.dispatchDueAnnouncements(config, env, project.deps);
    expect(result.results[0]).toMatchObject({ total: 26, sent: 1, failed: 25, removed: 20 });
    expect(project.subscriptions.map((s) => s.id).sort()).toEqual(["fcm0", "fcm1", "fcm2", "fcm3", "fcm4", "fresh"]);
    // The kept refusals are reported (with the credentials hint), never counted against the phones.
    expect(result.errors).toEqual(["push_auth_rejected"]);
    expect(project.subscriptions.every((s) => s.failed_count === 0)).toBe(true);
    expect(project.announcements.find((a) => a.id === "a1")?.sent_at).not.toBeNull();
  });

  it("with no current-key subscription yet, refusals of unknown-key ones still stop the pass and the announcement waits", async () => {
    const project = authFaultProject(40, 403, undefined);
    const result = await mod.dispatchDueAnnouncements(config, env, project.deps);
    expect(project.sendNotification.mock.calls.length).toBeLessThan(40);
    expect(result.errors).toEqual(["push_auth_stopped"]);
    expect(project.announcements.find((a) => a.id === "a1")?.sent_at).toBeNull();
    expect(project.subscriptions).toHaveLength(40);
  });

  it("401 is treated like 403, and a lone refusal among deliveries is reported but never counted", async () => {
    const project = authFaultProject(3, 401);
    const result = await mod.dispatchDueAnnouncements(config, env, project.deps);
    // Below the stop threshold every send is tried; but every current-key subscription was
    // refused and nothing was delivered, so the pass stops and gives the announcement back.
    expect(project.sendNotification).toHaveBeenCalledTimes(3);
    expect(result.errors).toEqual(["push_auth_stopped"]);
    expect(project.subscriptions.map((s) => s.failed_count)).toEqual([0, 1, 0]);
    expect(project.announcements.find((a) => a.id === "a1")?.sent_at).toBeNull();

    const mixed = fakeProject();
    mixed.sendNotification.mockImplementation(async (subscription: { endpoint: string }) => {
      if (subscription.endpoint.endsWith("/flaky")) throw errorFor(403);
      return { statusCode: 201 };
    });
    const out = await mod.dispatchDueAnnouncements(config, env, mixed.deps);
    expect(out.results[0]).toMatchObject({ total: 3, sent: 2, failed: 1, removed: 0 });
    expect(out.errors).toEqual(["push_auth_rejected"]);
    expect(mixed.subscriptions.find((s) => s.id === "s3")?.failed_count).toBe(1);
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

  it("never loses an announcement when the subscriptions cannot be loaded: it stays due and goes out next pass", async () => {
    const project = fakeProject();
    const realFetch = project.deps.fetch;
    let down = true;
    project.deps.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      if (down && href(input).includes("/rest/v1/push_subscriptions")) return json({ message: "boom" }, 503);
      return realFetch(input, init);
    }) as typeof fetch;
    const lines: string[] = [];
    const runner = mod.createDispatchRunner(config, env, { ...project.deps, log: (line) => lines.push(line) });
    const result = await runner();
    expect(result).toEqual({ ok: true, results: [], errors: ["subscriptions_http_503"] });
    expect(lines).toEqual(["[push] announcement dispatch failed: subscriptions_http_503"]);
    // Not claimed, nothing sent, no "0 / 0" delivery logged.
    expect(project.announcements.find((a) => a.id === "a1")?.sent_at).toBeNull();
    expect(project.calls.some((c) => c.url.includes("/rest/v1/announcements?id=") && c.method === "PATCH")).toBe(false);
    expect(project.calls.some((c) => c.url.includes("/announcement_deliveries"))).toBe(false);
    expect(project.sendNotification).not.toHaveBeenCalled();

    down = false;
    const next = await runner();
    expect(next.results).toEqual([{ id: "a1", title: "Doors open", total: 3, sent: 1, failed: 2, removed: 1 }]);
  });

  it("a subscriptions page cut at the 1 MiB read cap is an error, never 'nobody to send to': the announcement stays due", async () => {
    const project = fakeProject();
    const realFetch = project.deps.fetch;
    let oversized = true;
    project.deps.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      if (oversized && href(input).includes("/rest/v1/push_subscriptions") && (init?.method ?? "GET") === "GET") {
        // A page of long (but allowed) endpoints over 1 MiB: pushCall stops reading at its 1 MiB cap and answers json: null.
        const row = { id: "x", endpoint: `https://fcm.googleapis.com/fcm/send/${"e".repeat(1000)}`, p256dh: "p".repeat(200), auth: "a".repeat(60), failed_count: 0, push_public_key: config.pushPublicKey };
        return new Response(JSON.stringify(Array.from({ length: 1000 }, (_, i) => ({ ...row, id: `x${String(i)}` }))), { status: 200, headers: { "content-type": "application/json" } });
      }
      return realFetch(input, init);
    }) as typeof fetch;
    const lines: string[] = [];
    const runner = mod.createDispatchRunner(config, env, { ...project.deps, log: (line) => lines.push(line) });
    const result = await runner();
    expect(result).toEqual({ ok: true, results: [], errors: ["subscriptions_bad_page"] });
    expect(lines).toEqual(["[push] announcement dispatch failed: subscriptions_bad_page"]);
    // Not claimed, no "0 delivered" logged: the next pass sends it.
    expect(project.announcements.find((a) => a.id === "a1")?.sent_at).toBeNull();
    expect(project.calls.some((c) => c.url.includes("/announcement_deliveries"))).toBe(false);
    expect(project.sendNotification).not.toHaveBeenCalled();

    oversized = false;
    const next = await runner();
    expect(next.results).toEqual([{ id: "a1", title: "Doors open", total: 3, sent: 1, failed: 2, removed: 1 }]);
  });

  it("reads the subscriptions 250 rows a page by key (id order, ids after the last one read) until a short page, and sends to every row", async () => {
    const project = fakeProject();
    const pad = (i: number) => String(i).padStart(3, "0");
    project.subscriptions.splice(0, project.subscriptions.length, ...Array.from({ length: 600 }, (_, i) => ({ id: `s${pad(i)}`, endpoint: `https://fcm.googleapis.com/fcm/send/ok${pad(i)}`, p256dh: "p", auth: "a", failed_count: 0 })));
    const realFetch = project.deps.fetch;
    const pages: string[] = [];
    project.deps.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = href(input);
      const headers = (init?.headers ?? {}) as Record<string, string>;
      if (url.includes("/rest/v1/push_subscriptions?select=") && (init?.method ?? "GET") === "GET") {
        // PostgREST keyset paging: order=id.asc, limit=N, id=gt.<last id> (no offset Range).
        expect(headers.Range).toBeUndefined();
        const query = new URL(url).searchParams;
        pages.push(`${query.get("order") ?? ""} ${query.get("limit") ?? ""} ${query.get("id") ?? ""}`);
        const after = (query.get("id") ?? "").replace(/^gt\./, "");
        const rows = [...project.subscriptions].sort((a, b) => (a.id < b.id ? -1 : 1)).filter((s) => !after || s.id > after);
        const page = rows.slice(0, Number(query.get("limit")));
        // While the pages load, another instance removes two rows of the first page (a dead
        // endpoint, a sign-out): an offset window would now skip two devices of the next page.
        if (!after) for (const id of ["s010", "s020"]) project.subscriptions.splice(project.subscriptions.findIndex((s) => s.id === id), 1);
        return json(page, 200);
      }
      return realFetch(input, init);
    }) as typeof fetch;
    const result = await mod.dispatchDueAnnouncements(config, env, project.deps);
    expect(pages).toEqual(["id.asc 250 ", "id.asc 250 gt.s249", "id.asc 250 gt.s499"]);
    // Every device got the announcement, the two removed ones included (they were read before).
    expect(result.results).toEqual([{ id: "a1", title: "Doors open", total: 600, sent: 600, failed: 0, removed: 0 }]);
    const sentTo = new Set(project.sendNotification.mock.calls.map((c) => (c[0] as { endpoint: string }).endpoint));
    expect(sentTo.size).toBe(600);
  });

  it("stops reading a festival project answer past its 1 MiB cap instead of buffering it whole", async () => {
    const project = fakeProject();
    const realFetch = project.deps.fetch;
    let pulled = 0;
    project.deps.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      if (href(input).includes("/rest/v1/push_subscriptions?select=") && (init?.method ?? "GET") === "GET") {
        return new Response(new ReadableStream<Uint8Array>({
          pull(controller) {
            pulled += 1;
            if (pulled > 1000) { controller.close(); return; }
            controller.enqueue(new Uint8Array(64 * 1024).fill(0x20));
          },
        }), { status: 200, headers: { "content-type": "application/json" } });
      }
      return realFetch(input, init);
    }) as typeof fetch;
    const result = await mod.createDispatchRunner(config, env, { ...project.deps, log: () => undefined })();
    expect(result).toEqual({ ok: true, results: [], errors: ["subscriptions_bad_page"] });
    // 1 MiB is 16 chunks of 64 KiB: it stopped a few chunks past the cap, not after 64 MB.
    expect(pulled).toBeLessThan(25);
  });

  it("loads the subscriptions once per pass, and again only after a fan-out removed rows", async () => {
    const project = fakeProject();
    project.announcements.push(
      { id: "a3", title: "Second", body: null, url: null, publish_at: "2026-11-27T17:10:00Z", sent_at: null },
      { id: "a4", title: "Third", body: null, url: null, publish_at: "2026-11-27T17:20:00Z", sent_at: null },
    );
    const loads = () => project.calls.filter((c) => c.method === "GET" && c.url.includes("/rest/v1/push_subscriptions")).length;
    const result = await mod.dispatchDueAnnouncements(config, env, project.deps);
    // a1 removed the dead endpoint → reload once for a3; a3 removed nothing → a4 reuses it.
    expect(result.results.map((r) => [r.id, r.total, r.removed])).toEqual([["a1", 3, 1], ["a3", 2, 0], ["a4", 2, 0]]);
    expect(loads()).toBe(2);
  });

  it("reports a pass whose delivery log could not be written", async () => {
    const project = fakeProject();
    const realFetch = project.deps.fetch;
    project.deps.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      if (href(input).includes("/announcement_deliveries")) return json({ message: "boom" }, 500);
      return realFetch(input, init);
    }) as typeof fetch;
    const lines: string[] = [];
    const result = await mod.createDispatchRunner(config, env, { ...project.deps, log: (line) => lines.push(line) })();
    expect(result).toMatchObject({ ok: true, errors: ["delivery_log_http_500"] });
    expect(lines).toEqual(["[push] announcement dispatch failed: delivery_log_http_500"]);
  });

  it("an announcement deleted while it was being sent is not a dispatch failure", async () => {
    const project = fakeProject();
    const realFetch = project.deps.fetch;
    let status = 409;
    let code = "23503";
    project.deps.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      if (href(input).includes("/announcement_deliveries")) {
        return json({ code, message: 'insert or update on table "announcement_deliveries" violates foreign key constraint' }, status);
      }
      return realFetch(input, init);
    }) as typeof fetch;
    const lines: string[] = [];
    const result = await mod.createDispatchRunner(config, env, { ...project.deps, log: (line) => lines.push(line) })();
    expect(result).toMatchObject({ ok: true, results: [{ id: "a1" }] });
    expect(result).not.toHaveProperty("errors");
    expect(lines).toEqual([]);

    // Any other conflict is still reported.
    const other = fakeProject();
    const otherFetch = other.deps.fetch;
    other.deps.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      if (href(input).includes("/announcement_deliveries")) return json({ code, message: "conflict" }, status);
      return otherFetch(input, init);
    }) as typeof fetch;
    code = "23505";
    status = 409;
    const reported = await mod.dispatchDueAnnouncements(config, env, other.deps);
    expect(reported).toMatchObject({ ok: true, errors: ["delivery_log_http_409"] });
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

describe("bookmark reminders (schema 7)", () => {
  const NOW = Date.parse("2026-11-27T18:00:00Z");
  const MIN = 60 * 1000;
  const ANA = "a0000000-0000-4000-8000-000000000001";
  const BEN = "a0000000-0000-4000-8000-000000000002";
  const entry = (key: string, minutesAway: number, over: Partial<ReminderEntry> = {}): ReminderEntry => ({
    key, at: NOW + minutesAway * MIN, title: "Bachata basics", body: "Starts at 19:10 · Sala Salsa", url: "/workshops", ...over,
  });
  const plan = (...sessions: ReminderEntry[]): ReminderPlan => ({ leadMinutes: 10, sessions });

  /** A fake festival project: bookmarks, subscriptions (with owners) and reminders_sent with the claim's semantics. */
  function reminderProject(bookmarks: [string, string][], subscriptions: { id: string; user_id: string; endpoint: string; push_public_key?: string }[]) {
    const sent = new Set<string>();
    const subs = subscriptions.map((s) => ({ ...s, p256dh: "p", auth: "a", failed_count: 0 }));
    const calls: { method: string; url: string; body?: string }[] = [];
    const fetchFn = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = href(input);
      const method = init?.method ?? "GET";
      const body = typeof init?.body === "string" ? init.body : undefined;
      calls.push({ method, url, body });
      if (url.includes("/rest/v1/rpc/claim_session_reminders")) {
        // Schema 9: at most p_limit rows (≤ 1000) not recorded before. Without p_limit (schema 7)
        // every due row is recorded, but PostgREST returns at most 1000 of them (max_rows).
        const args = JSON.parse(body ?? "{}") as { p_session_ids: string[]; p_limit?: number };
        const keys = args.p_session_ids.slice(0, 200);
        const limit = typeof args.p_limit === "number" ? Math.max(1, Math.min(args.p_limit, 1000)) : Infinity;
        const rows = bookmarks
          .filter(([user, key]) => keys.includes(key) && subs.some((s) => s.user_id === user) && !sent.has(user + key))
          .slice(0, limit)
          .map(([user, key]) => { sent.add(user + key); return { user_id: user, session_id: key }; });
        return json(rows.slice(0, 1000));
      }
      if (url.includes("/rest/v1/rpc/release_session_reminders")) {
        const args = JSON.parse(body ?? "{}") as { p_user_ids: string[]; p_session_ids: string[] };
        let released = 0;
        args.p_user_ids.forEach((user, i) => { if (sent.delete(user + (args.p_session_ids[i] ?? ""))) released += 1; });
        return json(released);
      }
      if (url.includes("/rest/v1/push_subscriptions")) {
        if (method === "DELETE") {
          const id = /id=eq\.([^&]+)/.exec(url)?.[1];
          const i = subs.findIndex((s) => s.id === id);
          if (i >= 0) subs.splice(i, 1);
          return new Response(null, { status: 204 });
        }
        if (method === "PATCH") return new Response(null, { status: 204 });
        const users = /user_id=in\.\(([^)]*)\)/.exec(url)?.[1]?.split(",") ?? [];
        return json(subs.filter((s) => users.includes(s.user_id)));
      }
      if (url.includes("/rest/v1/announcements")) return json([]);
      return json({ message: "not found" }, 404);
    }) as unknown as typeof fetch;
    const sendNotification = vi.fn(async (subscription: { endpoint: string }) => {
      if (subscription.endpoint.endsWith("/gone")) throw Object.assign(new Error("gone"), { statusCode: 410 });
      return { statusCode: 201 };
    });
    return { calls, sent, subs, sendNotification, deps: { fetch: fetchFn, webpush: { sendNotification }, now: () => NOW } as Deps };
  }

  describe("dueReminderSessions", () => {
    it("picks sessions starting within the lead time and not started yet", () => {
      const sessions = [entry("s/past", -1), entry("s/now", 0), entry("s/soon", 3), entry("s/edge", 10), entry("s/later", 10.02), entry("s/tomorrow", 24 * 60)];
      expect(mod.dueReminderSessions(plan(...sessions), NOW).map((s) => s.key)).toEqual(["s/soon", "s/edge"]);
    });

    it("catches up after a missed minute or a restart, but never after the start", () => {
      const session = entry("s/one", 10);
      // The 10-minutes-before pass never ran (server down): a pass 4 minutes before still sends.
      expect(mod.dueReminderSessions(plan(session), NOW + 6 * MIN)).toHaveLength(1);
      expect(mod.dueReminderSessions(plan(session), NOW + 10 * MIN - 1)).toHaveLength(1);
      expect(mod.dueReminderSessions(plan(session), NOW + 10 * MIN)).toHaveLength(0);
      expect(mod.dueReminderSessions(plan(session), NOW + 11 * MIN)).toHaveLength(0);
    });

    it("ignores an empty or malformed plan", () => {
      expect(mod.dueReminderSessions(undefined, NOW)).toEqual([]);
      expect(mod.dueReminderSessions({ leadMinutes: 0, sessions: [entry("s/a", 1)] }, NOW)).toEqual([]);
      expect(mod.dueReminderSessions(plan(entry("bad key", 1), entry("s/(x)", 1)), NOW)).toEqual([]);
    });
  });

  it("claims, then pushes each claimed reminder to the attendee's subscriptions, expiring at the start", async () => {
    const project = reminderProject(
      [[ANA, "sec/s1"], [BEN, "sec/s1"], [BEN, "sec/s2"], [ANA, "sec/later"]],
      [
        { id: "p1", user_id: ANA, endpoint: "https://fcm.googleapis.com/fcm/send/ana" },
        { id: "p2", user_id: ANA, endpoint: "https://web.push.apple.com/ana-ipad" },
        { id: "p3", user_id: BEN, endpoint: "https://updates.push.services.mozilla.com/wpush/v2/ben" },
      ],
    );
    project.deps.reminders = plan(entry("sec/s1", 8), entry("sec/s2", 2, { title: "Pool party", body: "Starts at 18:02", url: "/" }), entry("sec/later", 45));
    const result = await mod.dispatchDueReminders(config, env, project.deps);
    expect(result).toEqual({ ok: true, sessions: 2, claimed: 3, sent: 4, failed: 0, removed: 0 });
    // One claim for both due sessions, with the service key.
    const claim = project.calls.filter((c) => c.url.includes("claim_session_reminders"));
    expect(claim).toHaveLength(1);
    expect(JSON.parse(claim[0]?.body ?? "{}")).toEqual({ p_session_ids: ["sec/s1", "sec/s2"], p_limit: 500 });
    const sends = project.sendNotification.mock.calls as unknown as [{ endpoint: string }, string, { TTL: number; urgency: string; timeout: number }][];
    expect(sends.map(([sub, payload]) => [sub.endpoint.split("/").pop(), (JSON.parse(payload) as { title: string }).title]).sort()).toEqual([
      ["ana", "Bachata basics"], ["ana-ipad", "Bachata basics"], ["ben", "Bachata basics"], ["ben", "Pool party"],
    ]);
    // The push service drops the message once the session has started.
    const ttlFor = (title: string) => sends.find(([, payload]) => (JSON.parse(payload) as { title: string }).title === title)?.[2].TTL;
    expect(ttlFor("Bachata basics")).toBe(8 * 60);
    expect(ttlFor("Pool party")).toBe(2 * 60);
    expect(sends[0]?.[2]).toMatchObject({ urgency: "high", timeout: 10000 });
  });

  it("never sends twice: a second pass, a restart or another instance finds nothing left to claim", async () => {
    const project = reminderProject([[ANA, "sec/s1"]], [{ id: "p1", user_id: ANA, endpoint: "https://fcm.googleapis.com/fcm/send/ana" }]);
    project.deps.reminders = plan(entry("sec/s1", 9));
    await mod.dispatchDueReminders(config, env, project.deps);
    expect(project.sendNotification).toHaveBeenCalledTimes(1);
    const again = await mod.dispatchDueReminders(config, env, project.deps);
    expect(again).toEqual({ ok: true, sessions: 1, claimed: 0, sent: 0, failed: 0, removed: 0 });
    expect(project.sendNotification).toHaveBeenCalledTimes(1);
    // Nothing is loaded or sent when the claim returns no row.
    expect(project.calls.filter((c) => c.url.includes("push_subscriptions"))).toHaveLength(1);
  });

  it("does not call the project when no session is due", async () => {
    const project = reminderProject([[ANA, "sec/s1"]], [{ id: "p1", user_id: ANA, endpoint: "https://fcm.googleapis.com/fcm/send/ana" }]);
    project.deps.reminders = plan(entry("sec/s1", 30));
    await expect(mod.dispatchDueReminders(config, env, project.deps)).resolves.toEqual({ ok: true, sessions: 0, claimed: 0, sent: 0, failed: 0, removed: 0 });
    expect(project.calls).toEqual([]);
  });

  it("goes through the hardened send path: allowlist, dead endpoints, per-send deadline", async () => {
    const project = reminderProject(
      [[ANA, "sec/s1"], [ANA, "sec/s2"]],
      [
        { id: "p1", user_id: ANA, endpoint: "https://fcm.googleapis.com/fcm/send/gone" },
        { id: "p2", user_id: ANA, endpoint: "https://169.254.169.254/latest" },
        { id: "p3", user_id: ANA, endpoint: "https://web.push.apple.com/hangs" },
      ],
    );
    project.sendNotification.mockImplementation(async (subscription: { endpoint: string }) => {
      if (subscription.endpoint.endsWith("/gone")) throw Object.assign(new Error("gone"), { statusCode: 410 });
      if (subscription.endpoint.endsWith("/hangs")) return new Promise(() => undefined);
      return { statusCode: 201 };
    });
    project.deps.reminders = plan(entry("sec/s1", 5), entry("sec/s2", 5));
    project.deps.limits = { sendTimeoutMs: 5, sendDeadlineMs: 20 };
    const result = await mod.dispatchDueReminders(config, env, project.deps);
    // 2 reminders × 3 subscriptions; nothing is sent, the pass still finishes.
    expect(result).toMatchObject({ ok: true, claimed: 2, sent: 0, failed: 6, removed: 2 });
    const contacted = project.sendNotification.mock.calls.map((c) => (c[0] as { endpoint: string }).endpoint);
    expect(contacted).not.toContain("https://169.254.169.254/latest");
    // A removed subscription is not contacted again for the second reminder.
    expect(contacted.filter((e) => e.endsWith("/gone"))).toHaveLength(1);
    expect(project.subs.map((s) => s.id)).toEqual(["p3"]);
  });

  it("reports log-safe codes when the claim or the subscription lookup fails", async () => {
    const project = reminderProject([[ANA, "sec/s1"]], []);
    project.deps.reminders = plan(entry("sec/s1", 5));
    project.deps.fetch = vi.fn(async () => json({ message: "function not found" }, 404)) as unknown as typeof fetch;
    await expect(mod.dispatchDueReminders(config, env, project.deps)).resolves.toMatchObject({ ok: false, error: "reminder_claim_http_404" });

    const second = reminderProject([[ANA, "sec/s1"]], [{ id: "p1", user_id: ANA, endpoint: "https://fcm.googleapis.com/fcm/send/ana" }]);
    second.deps.reminders = plan(entry("sec/s1", 5));
    const realFetch = second.deps.fetch;
    second.deps.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      if (href(input).includes("/push_subscriptions")) return json({ message: "boom" }, 503);
      return realFetch(input, init);
    }) as typeof fetch;
    await expect(mod.dispatchDueReminders(config, env, second.deps)).resolves.toMatchObject({ ok: true, claimed: 1, sent: 0, errors: ["reminder_subscriptions_http_503"] });
    // Nothing reached the attendee: the claim is given back, so the next pass (still before the start) retries it.
    expect(second.sent.size).toBe(0);
    second.deps.fetch = realFetch;
    await expect(mod.dispatchDueReminders(config, env, second.deps)).resolves.toMatchObject({ ok: true, claimed: 1, sent: 1 });
  });

  it("claims in chunks of 500 until a chunk comes back short: more than PostgREST's 1000-row cap are all sent once (R3-H4)", async () => {
    const users = Array.from({ length: 1200 }, (_, i) => `b0000000-0000-4000-8000-${String(i).padStart(12, "0")}`);
    const project = reminderProject(
      users.map((user) => [user, "sec/s1"] as [string, string]),
      users.map((user, i) => ({ id: `p${String(i)}`, user_id: user, endpoint: `https://fcm.googleapis.com/fcm/send/${String(i)}` })),
    );
    project.deps.reminders = plan(entry("sec/s1", 5));
    // How many pushes had gone out when each claim was made.
    const sentAtClaim: number[] = [];
    const realFetch = project.deps.fetch;
    project.deps.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      if (href(input).includes("claim_session_reminders")) sentAtClaim.push(project.sendNotification.mock.calls.length);
      return realFetch(input, init);
    }) as typeof fetch;
    const result = await mod.dispatchDueReminders(config, env, project.deps);
    expect(result).toEqual({ ok: true, sessions: 1, claimed: 1200, sent: 1200, failed: 0, removed: 0 });
    const claims = project.calls.filter((c) => c.url.includes("claim_session_reminders"));
    expect(claims.map((c) => (JSON.parse(c.body ?? "{}") as { p_limit: number }).p_limit)).toEqual([500, 500, 500]);
    // Each chunk is sent before the next one is claimed: at most once, chunk by chunk.
    expect(sentAtClaim).toEqual([0, 500, 1000]);
    // Every attendee got exactly one push.
    const endpoints = project.sendNotification.mock.calls.map((c) => (c[0] as { endpoint: string }).endpoint);
    expect(new Set(endpoints).size).toBe(1200);
    expect(endpoints).toHaveLength(1200);
  });

  it("without chunks (the schema-7 claim) the rows past PostgREST's cap would be recorded and never sent", async () => {
    // Guards the fake itself: the bug R3-H4 fixes is reproducible against it.
    const users = Array.from({ length: 1200 }, (_, i) => `b0000000-0000-4000-8000-${String(i).padStart(12, "0")}`);
    const project = reminderProject(users.map((user) => [user, "sec/s1"] as [string, string]), users.map((user, i) => ({ id: `p${String(i)}`, user_id: user, endpoint: `https://fcm.googleapis.com/fcm/send/${String(i)}` })));
    const res = await project.deps.fetch(`${URL_}/rest/v1/rpc/claim_session_reminders`, { method: "POST", body: JSON.stringify({ p_session_ids: ["sec/s1"] }) });
    expect(((await res.json()) as unknown[]).length).toBe(1000);
    expect(project.sent.size).toBe(1200);
  });

  it("a reminder chunk refused by our credentials is given back, not lost, and no further chunk is claimed", async () => {
    const users = Array.from({ length: 600 }, (_, i) => `c0000000-0000-4000-8000-${String(i).padStart(12, "0")}`);
    const project = reminderProject(
      users.map((user) => [user, "sec/s1"] as [string, string]),
      users.map((user, i) => ({ id: `p${String(i)}`, user_id: user, endpoint: `https://fcm.googleapis.com/fcm/send/${String(i)}`, push_public_key: config.pushPublicKey })),
    );
    project.deps.reminders = plan(entry("sec/s1", 5));
    project.sendNotification.mockImplementation(() => Promise.reject(Object.assign(new Error("forbidden"), { statusCode: 403 })));
    const result = await mod.dispatchDueReminders(config, env, project.deps);
    expect(result).toMatchObject({ ok: true, claimed: 500, sent: 0, errors: ["push_auth_stopped"] });
    expect(project.calls.filter((c) => c.url.includes("claim_session_reminders"))).toHaveLength(1);
    expect(project.calls.filter((c) => c.url.includes("release_session_reminders"))).toHaveLength(1);
    // Nothing stays recorded as sent: the next pass with working credentials reminds all 600.
    expect(project.sent.size).toBe(0);
    project.sendNotification.mockImplementation(async () => ({ statusCode: 201 }));
    await expect(mod.dispatchDueReminders(config, env, project.deps)).resolves.toMatchObject({ ok: true, claimed: 600, sent: 600 });
  });

  it("builds a byte-capped payload that opens the schedule, never an announcement popup", () => {
    const payload = JSON.parse(mod.buildReminderPayload(entry("sec/s1", 5))) as { id: string; title: string; body: string; url: string };
    expect(payload).toEqual({ id: "reminder:sec/s1", title: "Bachata basics", body: "Starts at 19:10 · Sala Salsa", url: "/workshops" });
    // The service worker only puts UUID ids in ?nid=; this one never matches.
    expect(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(payload.id)).toBe(false);
    const huge = mod.buildReminderPayload(entry("sec/s1", 5, { body: "é".repeat(5000) }));
    expect(Buffer.byteLength(huge, "utf8")).toBeLessThanOrEqual(3000);
  });

  describe("in the minute runner", () => {
    it("runs after the announcements and reports both", async () => {
      const project = reminderProject([[ANA, "sec/s1"]], [{ id: "p1", user_id: ANA, endpoint: "https://fcm.googleapis.com/fcm/send/ana" }]);
      const lines: string[] = [];
      const runner = mod.createDispatchRunner(config, env, { ...project.deps, reminders: plan(entry("sec/s1", 5)), log: (line) => lines.push(line) });
      const result = await runner();
      expect(result).toEqual({ ok: true, results: [], reminders: { sessions: 1, claimed: 1, sent: 1, failed: 0, removed: 0 } });
      expect(lines).toEqual([]);
    });

    it("still reminds when the announcement step fails, and logs both codes once", async () => {
      const project = reminderProject([[ANA, "sec/s1"]], [{ id: "p1", user_id: ANA, endpoint: "https://fcm.googleapis.com/fcm/send/ana" }]);
      const realFetch = project.deps.fetch;
      const lines: string[] = [];
      const fetchFn = (async (input: string | URL | Request, init?: RequestInit) => {
        if (href(input).includes("/rest/v1/announcements")) return json({ message: "boom" }, 500);
        if (href(input).includes("claim_session_reminders")) return json({ message: "missing" }, 404);
        return realFetch(input, init);
      }) as typeof fetch;
      const result = await mod.createDispatchRunner(config, env, { ...project.deps, fetch: fetchFn, reminders: plan(entry("sec/s1", 5)), log: (line) => lines.push(line) })();
      expect(result).toMatchObject({ ok: false, error: "announcements_http_500", errors: ["reminder_claim_http_404"] });
      expect(lines).toEqual(["[push] announcement dispatch failed: announcements_http_500, reminder_claim_http_404"]);
    });

    it("a hung reminder pass is still bounded by the pass deadline", async () => {
      const project = reminderProject([[ANA, "sec/s1"]], []);
      const fetchFn = (async (input: string | URL | Request) => {
        if (href(input).includes("claim_session_reminders")) return new Promise<Response>(() => undefined);
        return json([]);
      }) as typeof fetch;
      const lines: string[] = [];
      const runner = mod.createDispatchRunner(config, env, { ...project.deps, fetch: fetchFn, reminders: plan(entry("sec/s1", 5)), limits: { passDeadlineMs: 20 }, log: (line) => lines.push(line) });
      await expect(runner()).resolves.toEqual({ ok: false, error: "pass_deadline", results: [] });
      expect(lines).toEqual(["[push] announcement dispatch failed: pass_deadline"]);
    });

    it("without a reminder plan the pass is exactly the announcement pass", async () => {
      const project = reminderProject([], []);
      const result = await mod.createDispatchRunner(config, env, { ...project.deps, reminders: { leadMinutes: 10, sessions: [] } })();
      expect(result).toEqual({ ok: true, results: [] });
      expect(project.calls.some((c) => c.url.includes("claim_session_reminders"))).toBe(false);
    });
  });
});
