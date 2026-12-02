import { beforeEach, describe, expect, it, vi } from "vitest";
import { applicationServerKey, attendeeSessionKey, createAttendeeApi, fetchPublishedAnnouncement, isAllowedPushEndpoint, listPublishedAnnouncements, resetProjectsWithoutKind, sharedAttendeeApi } from "../attendee-api";

const backend = { url: "https://abcdefghijklmnopqrst.supabase.co", anonKey: "sb_publishable_anon" };
const href = (input: string | URL | Request): string => (typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url);

function memoryStorage() {
  const map = new Map<string, string>();
  return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => { map.set(k, v); }, removeItem: (k: string) => { map.delete(k); }, map };
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

describe("attendee api", () => {
  it("signs in anonymously once, stores the session per project and sends the token afterwards", async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    const fetchFn = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = href(input);
      calls.push({ url, init });
      if (url.endsWith("/auth/v1/signup")) return json({ access_token: "tok", refresh_token: "ref", expires_in: 3600, user: { id: "u1", is_anonymous: true } });
      if (url.includes("/rest/v1/rpc/register_push_subscription")) return new Response(null, { status: 204 });
      return json({ message: "nope" }, 404);
    }) as unknown as typeof fetch;
    const storage = memoryStorage();
    const api = createAttendeeApi(backend, { fetch: fetchFn, storage, now: () => 1_000_000 });

    await api.registerPushSubscription({ endpoint: "https://fcm.googleapis.com/fcm/send/x", keys: { p256dh: "p", auth: "a" } }, "UA");
    expect(calls.map((c) => c.url.replace(backend.url, ""))).toEqual(["/auth/v1/signup", "/rest/v1/rpc/register_push_subscription"]);
    const signup = calls[0]?.init?.headers as Record<string, string>;
    expect(signup.apikey).toBe("sb_publishable_anon");
    const register = calls[1]?.init;
    expect((register?.headers as Record<string, string>).Authorization).toBe("Bearer tok");
    expect(JSON.parse(register?.body as string)).toEqual({ p_endpoint: "https://fcm.googleapis.com/fcm/send/x", p_p256dh: "p", p_auth: "a", p_user_agent: "UA" });
    expect(storage.map.get(attendeeSessionKey(backend))).toContain('"userId":"u1"');

    // Second call reuses the session: no new sign-up.
    await api.registerPushSubscription({ endpoint: "https://fcm.googleapis.com/fcm/send/x", keys: { p256dh: "p", auth: "a" } });
    expect(calls.filter((c) => c.url.endsWith("/auth/v1/signup"))).toHaveLength(1);
  });

  it("records the push key the browser subscribed with (schema 9), only when it is a VAPID public key", async () => {
    const bodies: unknown[] = [];
    const fetchFn = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      if (href(input).endsWith("/auth/v1/signup")) return json({ access_token: "tok", refresh_token: "r", expires_in: 3600, user: { id: "u1" } });
      bodies.push(JSON.parse(init?.body as string));
      return new Response(null, { status: 204 });
    }) as unknown as typeof fetch;
    const api = createAttendeeApi(backend, { fetch: fetchFn, storage: memoryStorage(), now: () => 1_000_000 });
    const key = "B" + "A".repeat(86);
    const subscription = { endpoint: "https://fcm.googleapis.com/fcm/send/x", keys: { p256dh: "p", auth: "a" } };
    await api.registerPushSubscription({ ...subscription, pushPublicKey: ` ${key} ` });
    await api.registerPushSubscription({ ...subscription, pushPublicKey: "not-a-key" });
    expect(bodies).toEqual([
      { p_endpoint: subscription.endpoint, p_p256dh: "p", p_auth: "a", p_user_agent: null, p_push_public_key: key },
      { p_endpoint: subscription.endpoint, p_p256dh: "p", p_auth: "a", p_user_agent: null },
    ]);
  });

  it("refreshes an expiring session and signs in again when the refresh is refused", async () => {
    const storage = memoryStorage();
    storage.setItem(attendeeSessionKey(backend), JSON.stringify({ accessToken: "old", refreshToken: "r", expiresAt: 10, userId: "u1" }));
    let refreshStatus = 200;
    const fetchFn = vi.fn(async (input: string | URL | Request) => {
      const url = href(input);
      if (url.includes("grant_type=refresh_token")) return refreshStatus === 200 ? json({ access_token: "new", refresh_token: "r2", expires_in: 3600, user: { id: "u1" } }) : json({ error: "invalid_grant" }, 400);
      if (url.endsWith("/auth/v1/signup")) return json({ access_token: "fresh", refresh_token: "r3", expires_in: 3600, user: { id: "u2" } });
      if (url.includes("/rest/v1/push_subscriptions")) return new Response(null, { status: 204 });
      return json({}, 404);
    }) as unknown as typeof fetch;
    const api = createAttendeeApi(backend, { fetch: fetchFn, storage, now: () => 1_000_000 * 1000 });
    expect((await api.ensureSession()).accessToken).toBe("new");

    refreshStatus = 400;
    storage.setItem(attendeeSessionKey(backend), JSON.stringify({ accessToken: "old", refreshToken: "r", expiresAt: 10, userId: "u1" }));
    const api2 = createAttendeeApi(backend, { fetch: fetchFn, storage, now: () => 1_000_000 * 1000 });
    expect((await api2.ensureSession()).userId).toBe("u2");
    await expect(api2.removePushSubscription("https://fcm.googleapis.com/fcm/send/x")).resolves.toBeUndefined();
  });

  it("surfaces a failed registration and a project without anonymous sign-ins", async () => {
    const fetchFn = vi.fn(async (input: string | URL | Request) => {
      const url = href(input);
      if (url.endsWith("/auth/v1/signup")) return json({ msg: "Anonymous sign-ins are disabled" }, 422);
      return json({}, 404);
    }) as unknown as typeof fetch;
    const api = createAttendeeApi(backend, { fetch: fetchFn, storage: memoryStorage() });
    await expect(api.registerPushSubscription({ endpoint: "https://fcm.googleapis.com/fcm/send/x", keys: { p256dh: "p", auth: "a" } })).rejects.toMatchObject({ status: 422 });
  });

  it("decodes the VAPID public key into the bytes PushManager wants", () => {
    const key = applicationServerKey("BAECAw"); // 0x04 0x01 0x02 0x03, base64url without padding
    expect([...key]).toEqual([4, 1, 2, 3]);
    expect(key.buffer).toBeInstanceOf(ArrayBuffer);
  });
});

describe("push endpoint allowlist", () => {
  it("accepts the browsers' push services only", () => {
    expect(isAllowedPushEndpoint("https://fcm.googleapis.com/fcm/send/x")).toBe(true);
    expect(isAllowedPushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/x")).toBe(true);
    expect(isAllowedPushEndpoint("https://web.push.apple.com/x")).toBe(true);
    expect(isAllowedPushEndpoint("https://db5p.notify.windows.com/w/?token=x")).toBe(true);
    expect(isAllowedPushEndpoint("https://push.example/x")).toBe(false);
    expect(isAllowedPushEndpoint("https://fcm.googleapis.com.evil.test/x")).toBe(false);
    expect(isAllowedPushEndpoint("https://fcm.googleapis.com@evil.test/x")).toBe(false);
    expect(isAllowedPushEndpoint("http://fcm.googleapis.com/x")).toBe(false);
  });

  it("refuses to register any other endpoint, without calling the project", async () => {
    const fetchFn = vi.fn(async () => json({}, 200)) as unknown as typeof fetch;
    const api = createAttendeeApi(backend, { fetch: fetchFn, storage: memoryStorage() });
    await expect(api.registerPushSubscription({ endpoint: "https://169.254.169.254/latest", keys: { p256dh: "p", auth: "a" } })).rejects.toMatchObject({ status: 400 });
    expect(fetchFn).not.toHaveBeenCalled();
  });
});

describe("fetchPublishedAnnouncement", () => {
  const id = "b0000000-0000-4000-8000-000000000001";

  it("reads one announcement by id with the anon key only (no session), with its type", async () => {
    const fetchFn = vi.fn(async () => json([{ id, title: "Doors open", body: "Now", url: "/schedule", publish_at: "2026-11-05T10:00:00Z", kind: "schedule" }])) as unknown as typeof fetch;
    await expect(fetchPublishedAnnouncement(backend, id, { fetch: fetchFn })).resolves.toEqual({
      id, title: "Doors open", body: "Now", url: "/schedule", publishAt: "2026-11-05T10:00:00Z", kind: "schedule",
    });
    const [url, init] = (fetchFn as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${backend.url}/rest/v1/announcements?select=id,title,body,url,publish_at,kind,team,team_color&id=eq.${id}&limit=1`);
    expect(init.headers).toEqual({ apikey: "sb_publishable_anon", Accept: "application/json" });
  });

  it("is null for a malformed id (no request), an unknown or unpublished one, and failures", async () => {
    const fetchFn = vi.fn(async () => json([])) as unknown as typeof fetch;
    await expect(fetchPublishedAnnouncement(backend, "x&title=eq.Fake", { fetch: fetchFn })).resolves.toBeNull();
    expect(fetchFn).not.toHaveBeenCalled();
    await expect(fetchPublishedAnnouncement(backend, id, { fetch: fetchFn })).resolves.toBeNull();
    await expect(fetchPublishedAnnouncement(backend, id, { fetch: vi.fn(async () => json({ message: "x" }, 401)) as unknown as typeof fetch })).resolves.toBeNull();
    await expect(fetchPublishedAnnouncement(backend, id, { fetch: vi.fn(async () => { throw new TypeError("offline"); }) as unknown as typeof fetch })).resolves.toBeNull();
    await expect(fetchPublishedAnnouncement(backend, id, { fetch: vi.fn(async () => json([{ id: "c0000000-0000-4000-8000-000000000009", title: "Other", publish_at: "2026-11-05T10:00:00Z" }])) as unknown as typeof fetch })).resolves.toBeNull();
  });
});

describe("listPublishedAnnouncements (the inbox)", () => {
  // The "this project has no `kind` column" memo is module state: every test starts without it.
  beforeEach(() => {
    resetProjectsWithoutKind();
  });

  const rows = [
    { id: "a2", title: "Room 3 closed", body: "Leak", url: "https://tickets.example/x", publish_at: "2026-11-05T10:05:00Z", kind: "urgent" },
    { id: "a1", title: "Doors open", body: null, url: "/schedule?day=fri", publish_at: "2026-11-05T09:00:00Z", kind: "info" },
  ];

  it("reads the newest 50 PUBLISHED announcements with the anon key only (row-level security serves published ones)", async () => {
    const fetchFn = vi.fn(async () => json(rows)) as unknown as typeof fetch;
    const list = await listPublishedAnnouncements(backend, { fetch: fetchFn });
    expect(list.map((a) => [a.id, a.kind, a.url, a.publishAt])).toEqual([
      ["a2", "urgent", "https://tickets.example/x", "2026-11-05T10:05:00Z"],
      ["a1", "info", "/schedule?day=fri", "2026-11-05T09:00:00Z"],
    ]);
    const [url, init] = (fetchFn as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${backend.url}/rest/v1/announcements?select=id,title,body,url,publish_at,kind,team,team_color&order=publish_at.desc,id.desc&limit=50`);
    expect(init.headers).toEqual({ apikey: "sb_publishable_anon", Accept: "application/json" });
  });

  it("reads untyped rows, unknown types and missing types as info; drops rows that are not announcements and unsafe links", async () => {
    const fetchFn = vi.fn(async () => json([
      { id: "x1", title: "Old row", publish_at: "2026-11-05T09:00:00Z" },
      { id: "x2", title: "Later schema", publish_at: "2026-11-05T09:00:00Z", kind: "party" },
      { id: "x3", title: "No time" },
      { id: "x4", title: "Bad time", publish_at: "soon" },
      { id: "x5", title: "Evil link", publish_at: "2026-11-05T09:00:00Z", url: "//evil.test/p" },
      { id: "x6", title: "Evil link 2", publish_at: "2026-11-05T09:00:00Z", url: "javascript:alert(1)" },
      { id: "x7", title: "Evil link 3", publish_at: "2026-11-05T09:00:00Z", url: "/\\evil.test" },
      null,
    ])) as unknown as typeof fetch;
    const list = await listPublishedAnnouncements(backend, { fetch: fetchFn });
    expect(list.map((a) => [a.id, a.kind, a.url])).toEqual([
      ["x1", "info", null], ["x2", "info", null], ["x5", "info", null], ["x6", "info", null], ["x7", "info", null],
    ]);
  });

  it("falls back to the schema-9 columns once when the project has no kind yet, and remembers it", async () => {
    const legacy = { url: "https://legacylegacylegacyxx.supabase.co", anonKey: "sb_publishable_anon" };
    const urls: string[] = [];
    const fetchFn = vi.fn(async (input: string | URL | Request) => {
      const url = href(input);
      urls.push(url.replace(legacy.url, ""));
      return url.includes(",kind") ? json({ code: "42703", message: "column announcements.kind does not exist" }, 400) : json([{ id: "a1", title: "Doors", publish_at: "2026-11-05T09:00:00Z" }]);
    }) as unknown as typeof fetch;
    await expect(listPublishedAnnouncements(legacy, { fetch: fetchFn })).resolves.toMatchObject([{ id: "a1", kind: "info" }]);
    await listPublishedAnnouncements(legacy, { fetch: fetchFn });
    expect(urls).toEqual([
      "/rest/v1/announcements?select=id,title,body,url,publish_at,kind,team,team_color&order=publish_at.desc,id.desc&limit=50",
      "/rest/v1/announcements?select=id,title,body,url,publish_at,kind&order=publish_at.desc,id.desc&limit=50",
      "/rest/v1/announcements?select=id,title,body,url,publish_at&order=publish_at.desc,id.desc&limit=50",
      "/rest/v1/announcements?select=id,title,body,url,publish_at&order=publish_at.desc,id.desc&limit=50",
    ]);
  });

  it("reads a project before schema 25 without the house columns, and remembers it", async () => {
    const urls: string[] = [];
    const fetchFn = vi.fn(async (input: string | URL | Request) => {
      const url = href(input);
      urls.push(url.includes(",team") ? "house" : url.includes(",kind") ? "typed" : "untyped");
      return url.includes(",team") ? json({ code: "42703" }, 400) : json([]);
    }) as unknown as typeof fetch;
    await listPublishedAnnouncements(backend, { fetch: fetchFn });
    await listPublishedAnnouncements(backend, { fetch: fetchFn });
    expect(urls).toEqual(["house", "typed", "typed"]);
  });

  it("forgets a project's missing column when reset, as a fresh page load does (the project may have been upgraded)", async () => {
    const urls: string[] = [];
    let upgraded = false;
    const fetchFn = vi.fn(async (input: string | URL | Request) => {
      const url = href(input);
      urls.push(url.includes(",kind") ? "typed" : "untyped");
      return url.includes(",kind") && !upgraded ? json({ code: "42703" }, 400) : json([]);
    }) as unknown as typeof fetch;
    await listPublishedAnnouncements(backend, { fetch: fetchFn });
    await listPublishedAnnouncements(backend, { fetch: fetchFn });
    expect(urls).toEqual(["typed", "typed", "untyped", "untyped"]);
    upgraded = true;
    resetProjectsWithoutKind();
    await listPublishedAnnouncements(backend, { fetch: fetchFn });
    expect(urls.at(-1)).toBe("typed");
  });

  it("reads a house announcement's house and safe colour (schema 25); one without its house reads as info", async () => {
    const fetchFn = vi.fn(async () => json([
      { id: "h1", title: "Meet at the bar", publish_at: "2026-11-05T09:00:00Z", kind: "team", team: " Casa Fuego ", team_color: "#E5484D" },
      { id: "h2", title: "Odd colour", publish_at: "2026-11-05T09:00:00Z", kind: "team", team: "Agua", team_color: "red;background:url(x)" },
      { id: "h3", title: "No house", publish_at: "2026-11-05T09:00:00Z", kind: "team", team: null },
      { id: "h4", title: "House on info", publish_at: "2026-11-05T09:00:00Z", kind: "info", team: "Agua" },
    ])) as unknown as typeof fetch;
    const list = await listPublishedAnnouncements(backend, { fetch: fetchFn });
    expect(list.map((a) => [a.id, a.kind, a.team, a.teamColor])).toEqual([
      ["h1", "team", "Casa Fuego", "#E5484D"],
      ["h2", "team", "Agua", undefined],
      ["h3", "info", undefined, undefined],
      ["h4", "info", undefined, undefined],
    ]);
  });

  it("reads with the phone's attendee ACCOUNT token (a house's members see its announcements), never an anonymous one; a refused token reads without", async () => {
    const token = (claims: Record<string, unknown>) => `h.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.s`;
    const later = Math.floor(Date.now() / 1000) + 3600;
    const shared = sharedAttendeeApi(backend);
    const seen: (string | null)[] = [];
    let refuse = false;
    const fetchFn = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
      const auth = (init?.headers as Record<string, string> | undefined)?.Authorization ?? null;
      seen.push(auth);
      return refuse && auth ? json({ message: "JWT expired" }, 401) : json([]);
    }) as unknown as typeof fetch;
    try {
      shared.replaceSession({ accessToken: token({ sub: "u1", is_anonymous: false }), refreshToken: "r", expiresAt: later, userId: "u1" });
      await listPublishedAnnouncements(backend, { fetch: fetchFn });
      refuse = true;
      await listPublishedAnnouncements(backend, { fetch: fetchFn });
      shared.replaceSession({ accessToken: token({ sub: "u2", is_anonymous: true }), refreshToken: "r", expiresAt: later, userId: "u2" });
      await listPublishedAnnouncements(backend, { fetch: fetchFn });
      shared.replaceSession({ accessToken: token({ sub: "u1", is_anonymous: false }), refreshToken: "r", expiresAt: 1, userId: "u1" });
      await listPublishedAnnouncements(backend, { fetch: fetchFn });
    } finally {
      shared.replaceSession(null);
    }
    const account = "Bearer " + token({ sub: "u1", is_anonymous: false });
    // Account; account refused then anon; anonymous session = anon; expired account token = anon.
    expect(seen).toEqual([account, account, null, null, null]);
  });

  it("answers an unreachable project with the client's own error (status 0), like every other call", async () => {
    await expect(listPublishedAnnouncements(backend, { fetch: vi.fn(async () => { throw new TypeError("offline"); }) as unknown as typeof fetch }))
      .rejects.toMatchObject({ name: "AttendeeApiError", status: 0 });
  });

  it("throws on any other failure (the inbox backs off), never on a 400 that is not the missing column", async () => {
    await expect(listPublishedAnnouncements(backend, { fetch: vi.fn(async () => json({ code: "PGRST100" }, 400)) as unknown as typeof fetch })).rejects.toMatchObject({ status: 400 });
    await expect(listPublishedAnnouncements(backend, { fetch: vi.fn(async () => json({}, 503)) as unknown as typeof fetch })).rejects.toMatchObject({ status: 503 });
    await expect(listPublishedAnnouncements(backend, { fetch: vi.fn(async () => { throw new TypeError("offline"); }) as unknown as typeof fetch })).rejects.toThrow();
  });
});

describe("bookmark sync calls (schema 7)", () => {
  function signedIn(handler: (url: string) => Response) {
    const calls: { method: string; url: string; body?: string; headers: Record<string, string> }[] = [];
    const fetchFn = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = href(input);
      calls.push({ method: init?.method ?? "GET", url: url.replace(backend.url, ""), body: init?.body as string | undefined, headers: init?.headers as Record<string, string> });
      return handler(url);
    }) as unknown as typeof fetch;
    const storage = memoryStorage();
    storage.setItem(attendeeSessionKey(backend), JSON.stringify({ accessToken: "tok", refreshToken: "r", expiresAt: 9_999_999_999, userId: "u1" }));
    return { api: createAttendeeApi(backend, { fetch: fetchFn, storage, now: () => 1_000_000 }), calls };
  }

  it("lists the attendee's own bookmark keys with their token", async () => {
    const { api, calls } = signedIn(() => json([{ session_id: "sec/s1" }, { session_id: "sec/s2" }, { nope: 1 }]));
    await expect(api.listBookmarks()).resolves.toEqual(["sec/s1", "sec/s2"]);
    expect(calls[0]).toMatchObject({ method: "GET", url: "/rest/v1/bookmarks?select=session_id&limit=1000" });
    expect(calls[0]?.headers.Authorization).toBe("Bearer tok");
  });

  it("adds keys idempotently in batches, skipping malformed ones", async () => {
    const { api, calls } = signedIn(() => new Response(null, { status: 201 }));
    const keys = Array.from({ length: 250 }, (_, i) => `sec/s${String(i)}`);
    await api.addBookmarks([...keys, "bad key"]);
    expect(calls.map((c) => c.method)).toEqual(["POST", "POST"]);
    expect(calls[0]?.headers.Prefer).toBe("resolution=ignore-duplicates,return=minimal");
    const rows = [...JSON.parse(calls[0]?.body ?? "[]") as { session_id: string }[], ...JSON.parse(calls[1]?.body ?? "[]") as { session_id: string }[]];
    expect(rows.map((r) => r.session_id)).toEqual(keys);
  });

  it("removes keys with a quoted in-list filter, and clears everything", async () => {
    const { api, calls } = signedIn(() => new Response(null, { status: 204 }));
    await api.removeBookmarks(["sec/s.1", "sec/s:2"]);
    expect(calls[0]?.method).toBe("DELETE");
    expect(decodeURIComponent(calls[0]?.url ?? "")).toBe('/rest/v1/bookmarks?session_id=in.("sec/s.1","sec/s:2")');
    await api.clearBookmarks();
    expect(calls[1]).toMatchObject({ method: "DELETE", url: "/rest/v1/bookmarks?session_id=not.is.null" });
  });

  it("throws on a refused call so the sync retries later", async () => {
    const { api } = signedIn(() => json({ message: "bookmarks limit reached", code: "54000" }, 400));
    await expect(api.addBookmarks(["sec/s1"])).rejects.toThrow("Could not save bookmarks.");
    await expect(api.removeBookmarks(["sec/s1"])).rejects.toThrow("Could not remove bookmarks.");
    await expect(api.listBookmarks()).rejects.toThrow("Could not load bookmarks.");
  });
});

describe("points pool calls (schema 35)", () => {
  function signedIn(handler: (url: string) => Response) {
    const calls: { method: string; url: string; body?: string; headers: Record<string, string> }[] = [];
    const fetchFn = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = href(input);
      calls.push({ method: init?.method ?? "GET", url: url.replace(backend.url, ""), body: init?.body as string | undefined, headers: init?.headers as Record<string, string> });
      return handler(url);
    }) as unknown as typeof fetch;
    const storage = memoryStorage();
    storage.setItem(attendeeSessionKey(backend), JSON.stringify({ accessToken: "tok", refreshToken: "r", expiresAt: 9_999_999_999, userId: "u1" }));
    return { api: createAttendeeApi(backend, { fetch: fetchFn, storage, now: () => 1_000_000 }), calls };
  }

  it("answers a pool through the answer rpc and returns a correct result with its points", async () => {
    const { api, calls } = signedIn(() => json({ status: "correct", option_id: "y2020", correct: true, points: 2, total: 11 }));
    await expect(api.answerPoll("name-the-mascot", "y2020")).resolves.toEqual({
      status: "correct", optionId: "y2020", correct: true, points: 2, total: 11,
    });
    expect(calls[0]).toMatchObject({ method: "POST", url: "/rest/v1/rpc/answer_poll" });
    expect(JSON.parse(calls[0]?.body ?? "{}")).toEqual({ p_poll_id: "name-the-mascot", p_option_id: "y2020" });
    expect(calls[0]?.headers.Authorization).toBe("Bearer tok");
  });

  it("reports a wrong answer (earns nothing, locked)", async () => {
    const { api } = signedIn(() => json({ status: "wrong", option_id: "y2019", correct: false, points: 0, total: 5 }));
    await expect(api.answerPoll("name-the-mascot", "y2019")).resolves.toEqual({
      status: "wrong", optionId: "y2019", correct: false, points: 0, total: 5,
    });
  });

  it("reports an answered pool as already answered, with its result", async () => {
    const { api } = signedIn(() => json({ status: "already", option_id: "y2019", correct: false, points: 0, total: 8 }));
    await expect(api.answerPoll("name-the-mascot", "y2020")).resolves.toEqual({
      status: "already", optionId: "y2019", correct: false, points: 0, total: 8,
    });
  });

  it("reads the attendee's own answers with their result and explanation, dropping malformed rows", async () => {
    const { api, calls } = signedIn(() => json([
      { poll_id: "quiz-a", option_id: "y2020", correct: true, explanation: "They met in 2020." },
      { poll_id: "quiz-b", option_id: "rot-8", correct: false, explanation: null },
      { poll_id: "quiz-c", option_id: "old", correct: null }, // before schema 36: only correct answers were stored
      { nope: 1 },
    ]));
    await expect(api.listPollAnswers()).resolves.toEqual({
      "quiz-a": { optionId: "y2020", correct: true, explanation: "They met in 2020." },
      "quiz-b": { optionId: "rot-8", correct: false, explanation: undefined },
      "quiz-c": { optionId: "old", correct: true, explanation: undefined },
    });
    expect(calls[0]).toMatchObject({ method: "POST", url: "/rest/v1/rpc/my_pool_answers" });
  });

  it("falls back to the poll_votes table on a project before schema 37", async () => {
    const { api, calls } = signedIn((url) => (url.includes("/rpc/my_pool_answers")
      ? json({ code: "PGRST202", message: "Could not find the function" }, 404)
      : json([{ poll_id: "quiz-a", option_id: "y2020", correct: true }])));
    await expect(api.listPollAnswers()).resolves.toEqual({ "quiz-a": { optionId: "y2020", correct: true, explanation: undefined } });
    expect(calls[1]).toMatchObject({ method: "GET", url: "/rest/v1/poll_votes?select=poll_id,option_id,correct" });
  });

  it("returns the explanation an answer unlocks", async () => {
    const { api } = signedIn(() => json({ status: "wrong", option_id: "a", correct: false, points: 0, total: 3, explanation: "Respect the distance." }));
    await expect(api.answerPoll("anita-1", "a")).resolves.toMatchObject({ status: "wrong", explanation: "Respect the distance." });
  });

  it("reports a cast or changed vote", async () => {
    const { api } = signedIn(() => json({ status: "voted", option_id: "balance", correct: true, points: 0, total: 3 }));
    await expect(api.answerPoll("choreo", "balance")).resolves.toMatchObject({ status: "voted", optionId: "balance", correct: true });
  });

  it("sends a free-text answer and reports its result", async () => {
    const { api, calls } = signedIn(() => json({ status: "answered", points: 1, total: 4, explanation: "Thanks!" }));
    await expect(api.answerPollText("feedback", "More bachata sensual!")).resolves.toEqual({
      status: "answered", points: 1, total: 4, explanation: "Thanks!",
    });
    expect(calls[0]).toMatchObject({ method: "POST", url: "/rest/v1/rpc/answer_poll_text" });
    expect(JSON.parse(calls[0]?.body ?? "{}")).toEqual({ p_poll_id: "feedback", p_answer: "More bachata sensual!" });
  });

  it("submits a survey and reports the team that earned the points", async () => {
    const { api, calls } = signedIn(() => json({ status: "submitted", team: "Eledancers", points: 1, counted: true }));
    await expect(api.submitSurvey("bb26", { overall: 5 })).resolves.toEqual({ status: "submitted", team: "Eledancers", points: 1, counted: true });
    expect(calls[0]).toMatchObject({ method: "POST", url: "/rest/v1/rpc/submit_survey" });
    expect(JSON.parse(calls[0]?.body ?? "{}")).toEqual({ p_survey_id: "bb26", p_answers: { overall: 5 } });
  });

  it("reads where the attendee stands with a survey", async () => {
    const { api, calls } = signedIn(() => json({ status: "closed", team: null, points: 0 }));
    await expect(api.surveyStatus("bb26")).resolves.toEqual({ status: "closed", team: null, points: 0 });
    expect(calls[0]).toMatchObject({ method: "POST", url: "/rest/v1/rpc/survey_status" });
  });

  it("reads a full survey (5000 responses, schema 42) as full, not open", async () => {
    const { api } = signedIn(() => json({ status: "full", team: null, points: 0 }));
    await expect(api.surveyStatus("bb26")).resolves.toEqual({ status: "full", team: null, points: 0 });
  });

  it("surfaces a refused survey submission", async () => {
    const { api } = signedIn(() => json({ message: "survey_closed" }, 400));
    await expect(api.submitSurvey("bb26", { a: 1 })).rejects.toThrow("survey_closed");
  });

  it("surfaces the server error code when an answer is refused (e.g. no_pass)", async () => {
    const { api } = signedIn(() => json({ message: "no_pass" }, 400));
    await expect(api.answerPoll("p", "o")).rejects.toThrow("no_pass");
  });
});

describe("attendee api identity switching (attendee accounts)", () => {
  function memory() {
    const map = new Map<string, string>();
    return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => { map.set(k, v); }, removeItem: (k: string) => { map.delete(k); }, map };
  }
  const account = { accessToken: "acc-token", refreshToken: "acc-r", expiresAt: 9_999_999_999, userId: "acc-1" };

  it("replaceSession swaps the identity every call uses and tells the listeners once per change", async () => {
    const tokens: string[] = [];
    const fetchFn = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = href(input);
      if (url.endsWith("/auth/v1/signup")) return json({ access_token: "anon", refresh_token: "r", expires_in: 3600, user: { id: "anon-1" } });
      tokens.push((init?.headers as Record<string, string>).Authorization ?? "");
      return json([]);
    }) as unknown as typeof fetch;
    const storage = memory();
    const api = createAttendeeApi(backend, { fetch: fetchFn, storage, now: () => 1_000_000 });
    const listener = vi.fn();
    api.onSessionChange(listener);
    await api.listBookmarks();
    api.replaceSession(account);
    api.replaceSession({ ...account, accessToken: "acc-token-2" });
    await api.listBookmarks();
    expect(tokens).toEqual(["Bearer anon", "Bearer acc-token-2"]);
    expect(listener.mock.calls.map(([next, previous]) => [(next as { userId: string } | null)?.userId, (previous as { userId: string } | null)?.userId])).toEqual([
      ["anon-1", undefined],
      ["acc-1", "anon-1"],
    ]);
    expect(storage.map.get(attendeeSessionKey(backend))).toContain('"userId":"acc-1"');
    api.replaceSession(null);
    expect(api.session).toBeNull();
    expect(storage.map.has(attendeeSessionKey(backend))).toBe(false);
  });

  it("an anonymous sign-in still running when an account signs in never overwrites the account", async () => {
    let answer: (r: Response) => void = () => undefined;
    const fetchFn = vi.fn((input: string | URL | Request) => {
      if (href(input).endsWith("/auth/v1/signup")) return new Promise<Response>((resolve) => { answer = resolve; });
      return Promise.resolve(json([]));
    }) as unknown as typeof fetch;
    const api = createAttendeeApi(backend, { fetch: fetchFn, storage: memory(), now: () => 1_000_000 });
    const pending = api.ensureSession();
    await vi.waitFor(() => { expect(fetchFn).toHaveBeenCalled(); });
    api.replaceSession(account);
    answer(json({ access_token: "anon", refresh_token: "r", expires_in: 3600, user: { id: "anon-1" } }));
    await expect(pending).resolves.toMatchObject({ userId: "acc-1" });
    expect(api.session?.userId).toBe("acc-1");
  });

  it("a refresh that finishes after a sign-in keeps the new session", async () => {
    let answer: (r: Response) => void = () => undefined;
    const fetchFn = vi.fn((input: string | URL | Request) => {
      if (href(input).includes("grant_type=refresh_token")) return new Promise<Response>((resolve) => { answer = resolve; });
      return Promise.resolve(json([]));
    }) as unknown as typeof fetch;
    const storage = memory();
    storage.setItem(attendeeSessionKey(backend), JSON.stringify({ accessToken: "old", refreshToken: "r", expiresAt: 10, userId: "anon-1" }));
    const api = createAttendeeApi(backend, { fetch: fetchFn, storage, now: () => 1_000_000 });
    const pending = api.ensureSession();
    await vi.waitFor(() => { expect(fetchFn).toHaveBeenCalled(); });
    api.replaceSession(account);
    answer(json({ access_token: "new", refresh_token: "r2", expires_in: 3600, user: { id: "anon-1" } }));
    await expect(pending).resolves.toMatchObject({ userId: "acc-1" });
  });
});
