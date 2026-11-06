import { describe, expect, it, vi } from "vitest";
import { AttendeeApiError, attendeeSessionKey, createAttendeeApi } from "../attendee-api";

/**
 * Auth behaviour of the attendee client, observed through its public surface
 * (`ensureSession`, `session`, `registerPushSubscription`, `removePushSubscription`)
 * and the requests it makes: the revoked-session retry, the refresh on expiry,
 * failure mapping and the storage fallbacks.
 */
const backend = { url: "https://abcdefghijklmnopqrst.supabase.co", anonKey: "sb_publishable_anon" };
const sub = { endpoint: "https://fcm.googleapis.com/fcm/send/x", keys: { p256dh: "p", auth: "a" } };
const NOW_S = 1_000_000;
const now = () => NOW_S * 1000;

const href = (input: string | URL | Request): string => (typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url);
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const authBody = (token: string, userId: string, extra: Record<string, unknown> = {}) => ({
  access_token: token,
  refresh_token: `${token}-refresh`,
  expires_in: 3600,
  user: { id: userId },
  ...extra,
});

function memoryStorage(initial?: Record<string, string>) {
  const map = new Map<string, string>(Object.entries(initial ?? {}));
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { map.set(k, v); },
    removeItem: (k: string) => { map.delete(k); },
    map,
  };
}

interface Recorded { path: string; method?: string; auth?: string; body?: string }

/** A scripted backend: every request is recorded; `handler` answers by path. */
function scriptedFetch(handler: (path: string, rec: Recorded) => Response | Promise<Response>) {
  const calls: Recorded[] = [];
  const fn = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const path = href(input).replace(backend.url, "");
    const headers = (init?.headers ?? {}) as Record<string, string>;
    const rec: Recorded = { path, method: init?.method, auth: headers.Authorization, body: init?.body as string | undefined };
    calls.push(rec);
    return handler(path, rec);
  }) as unknown as typeof fetch;
  return { fn, calls };
}

const stored = (storage: ReturnType<typeof memoryStorage>) => {
  const raw = storage.map.get(attendeeSessionKey(backend));
  return raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
};

describe("attendee api: rejected access token (401) (SEC-APP-5)", () => {
  const session = (over: Record<string, unknown> = {}) =>
    JSON.stringify({ accessToken: "stale", refreshToken: "r", expiresAt: NOW_S + 3600, userId: "old-user", ...over });
  const REGISTER = "/rest/v1/rpc/register_push_subscription";

  it("on 'JWT expired' refreshes the still-valid refresh token and retries once: same user, no new anonymous sign-in", async () => {
    const storage = memoryStorage({ [attendeeSessionKey(backend)]: session() });
    const { fn, calls } = scriptedFetch((path, rec) => {
      if (path.startsWith("/auth/v1/token?grant_type=refresh_token")) return json(authBody("renewed", "old-user"));
      if (path.startsWith(REGISTER)) {
        return rec.auth === "Bearer renewed" ? new Response(null, { status: 204 }) : json({ code: "PGRST301", message: "JWT expired" }, 401);
      }
      return json({}, 404);
    });
    const api = createAttendeeApi(backend, { fetch: fn, storage, now });

    await expect(api.registerPushSubscription(sub)).resolves.toBe("old-user");

    expect(calls.map((c) => `${c.method ?? "GET"} ${c.path.split("?")[0] ?? ""} ${c.auth ?? "-"}`)).toEqual([
      `POST ${REGISTER} Bearer stale`,
      "POST /auth/v1/token -",
      `POST ${REGISTER} Bearer renewed`,
    ]);
    expect(JSON.parse(calls[1]?.body ?? "{}")).toEqual({ refresh_token: "r" });
    // The retried request carries the same payload.
    expect(calls[2]?.body).toBe(calls[0]?.body);
    // The identity is kept (bookmarks and subscription stay under it), only the tokens are replaced.
    expect(api.session?.userId).toBe("old-user");
    expect(stored(storage)).toMatchObject({ accessToken: "renewed", userId: "old-user" });
  });

  it("signs in anonymously again ONLY when GoTrue definitively revokes the refresh token", async () => {
    const storage = memoryStorage({ [attendeeSessionKey(backend)]: session({ accessToken: "revoked" }) });
    const { fn, calls } = scriptedFetch((path, rec) => {
      if (path.startsWith("/auth/v1/token")) return json({ error: "invalid_grant" }, 400);
      if (path === "/auth/v1/signup") return json(authBody("fresh", "new-user"));
      if (path.startsWith(REGISTER)) {
        return rec.auth === "Bearer fresh" ? new Response(null, { status: 204 }) : json({ message: "JWT expired" }, 401);
      }
      return json({}, 404);
    });
    const api = createAttendeeApi(backend, { fetch: fn, storage, now });

    await expect(api.registerPushSubscription(sub)).resolves.toBe("new-user");

    expect(calls.map((c) => `${c.method ?? "GET"} ${c.path.split("?")[0] ?? ""} ${c.auth ?? "-"}`)).toEqual([
      `POST ${REGISTER} Bearer revoked`,
      "POST /auth/v1/token -",
      "POST /auth/v1/signup -",
      `POST ${REGISTER} Bearer fresh`,
    ]);
    expect(api.session?.userId).toBe("new-user");
    expect(stored(storage)).toMatchObject({ accessToken: "fresh", userId: "new-user" });
  });

  it("keeps the session when the refresh after a 401 hits a hiccup (5xx): retryable error, same user", async () => {
    const storage = memoryStorage({ [attendeeSessionKey(backend)]: session() });
    const { fn, calls } = scriptedFetch((path) => {
      if (path.startsWith("/auth/v1/token")) return json({ message: "upstream" }, 503);
      return json({ message: "JWT expired" }, 401);
    });
    const api = createAttendeeApi(backend, { fetch: fn, storage, now });

    await expect(api.registerPushSubscription(sub)).rejects.toMatchObject({ name: "AttendeeApiError", status: 503 });

    expect(calls.map((c) => c.path.split("?")[0])).toEqual([REGISTER, "/auth/v1/token"]);
    expect(stored(storage)).toMatchObject({ userId: "old-user", refreshToken: "r" });
    expect(api.session?.userId).toBe("old-user");
  });

  it("does not loop: a second 401 after the renewed retry is reported as the failure", async () => {
    const storage = memoryStorage({ [attendeeSessionKey(backend)]: session() });
    const { fn, calls } = scriptedFetch((path) => {
      if (path.startsWith("/auth/v1/token")) return json(authBody("renewed", "old-user"));
      return json({ message: "still unauthorized" }, 401);
    });
    const api = createAttendeeApi(backend, { fetch: fn, storage, now });

    await expect(api.registerPushSubscription(sub)).rejects.toMatchObject({ name: "AttendeeApiError", status: 401, message: "still unauthorized" });

    // call (401), refresh, retry (401): nothing further.
    expect(calls.map((c) => c.path.split("?")[0])).toEqual([REGISTER, "/auth/v1/token", REGISTER]);
    expect(api.session?.userId).toBe("old-user");
  });

  it("shares one refresh between concurrent calls that all got a 401", async () => {
    const storage = memoryStorage({ [attendeeSessionKey(backend)]: session() });
    const { fn, calls } = scriptedFetch(async (path, rec) => {
      await Promise.resolve();
      if (path.startsWith("/auth/v1/token")) return json(authBody("renewed", "old-user"));
      return rec.auth === "Bearer renewed" ? json([]) : json({ message: "JWT expired" }, 401);
    });
    const api = createAttendeeApi(backend, { fetch: fn, storage, now });

    await Promise.all([api.listBookmarks(), api.listBookmarks(), api.listBookmarks()]);

    expect(calls.filter((c) => c.path.startsWith("/auth/v1/token"))).toHaveLength(1);
    expect(calls.filter((c) => c.path === "/auth/v1/signup")).toHaveLength(0);
  });

  it("fails with the sign-in error when re-authentication is refused after a revoked refresh", async () => {
    const { fn } = scriptedFetch((path) => {
      if (path.startsWith("/auth/v1/token")) return json({ error: "invalid_grant" }, 400);
      if (path === "/auth/v1/signup") return json({ msg: "Anonymous sign-ins are disabled" }, 422);
      return json({}, 401);
    });
    const storage = memoryStorage({ [attendeeSessionKey(backend)]: session() });
    const api = createAttendeeApi(backend, { fetch: fn, storage, now });

    await expect(api.removePushSubscription(sub.endpoint)).rejects.toMatchObject({ status: 422, message: "Anonymous sign-in is not available." });
    // The revoked session was dropped rather than kept around.
    expect(api.session).toBeNull();
    expect(stored(storage)).toBeNull();
  });
});

describe("attendee api: refresh on expiry", () => {
  const expired = JSON.stringify({ accessToken: "old", refreshToken: "ref-old", expiresAt: NOW_S - 10, userId: "u1" });

  it("refreshes with the stored refresh token instead of signing in again", async () => {
    const storage = memoryStorage({ [attendeeSessionKey(backend)]: expired });
    const { fn, calls } = scriptedFetch((path) => {
      if (path.startsWith("/auth/v1/token?grant_type=refresh_token")) return json(authBody("renewed", "u1"));
      return json({}, 404);
    });
    const api = createAttendeeApi(backend, { fetch: fn, storage, now });

    const session = await api.ensureSession();

    expect(session).toMatchObject({ accessToken: "renewed", userId: "u1" });
    expect(calls).toHaveLength(1);
    expect(JSON.parse(calls[0]?.body ?? "{}")).toEqual({ refresh_token: "ref-old" });
    expect(stored(storage)).toMatchObject({ accessToken: "renewed", refreshToken: "renewed-refresh" });
  });

  it("refreshes a session that is within a minute of expiring, and leaves a comfortably valid one alone", async () => {
    const soon = JSON.stringify({ accessToken: "a", refreshToken: "r", expiresAt: NOW_S + 30, userId: "u1" });
    const later = JSON.stringify({ accessToken: "a", refreshToken: "r", expiresAt: NOW_S + 600, userId: "u1" });

    const refreshing = scriptedFetch(() => json(authBody("renewed", "u1")));
    await createAttendeeApi(backend, { fetch: refreshing.fn, storage: memoryStorage({ [attendeeSessionKey(backend)]: soon }), now }).ensureSession();
    expect(refreshing.calls).toHaveLength(1);

    const idle = scriptedFetch(() => json({}, 500));
    const s = await createAttendeeApi(backend, { fetch: idle.fn, storage: memoryStorage({ [attendeeSessionKey(backend)]: later }), now }).ensureSession();
    expect(idle.calls).toHaveLength(0);
    expect(s.accessToken).toBe("a");
  });

  it("uses the server's absolute expires_at when given, else now + expires_in", async () => {
    const abs = scriptedFetch(() => json(authBody("t", "u", { expires_at: NOW_S + 123 })));
    const a = await createAttendeeApi(backend, { fetch: abs.fn, storage: memoryStorage(), now }).ensureSession();
    expect(a.expiresAt).toBe(NOW_S + 123);

    const rel = scriptedFetch(() => json(authBody("t", "u", { expires_in: 100 })));
    const b = await createAttendeeApi(backend, { fetch: rel.fn, storage: memoryStorage(), now }).ensureSession();
    expect(b.expiresAt).toBe(NOW_S + 100);
  });

  it("tells renewal listeners about this tab's refresh of the same user only (SEC-APP-1 re-check)", async () => {
    const storage = memoryStorage({ [attendeeSessionKey(backend)]: expired });
    const { fn } = scriptedFetch((path) => {
      if (path.startsWith("/auth/v1/token")) return json(authBody("renewed", "u1"));
      if (path === "/auth/v1/signup") return json(authBody("fresh", "u9"));
      return json({}, 404);
    });
    const api = createAttendeeApi(backend, { fetch: fn, storage, now });
    const renewed = vi.fn();
    const off = api.onSessionRenewed(renewed);
    await api.ensureSession();
    expect(renewed).toHaveBeenCalledTimes(1);
    expect(renewed).toHaveBeenCalledWith(expect.objectContaining({ accessToken: "renewed", userId: "u1" }));
    // A change of identity is not a renewal (onSessionChange tells those).
    api.replaceSession(null);
    await api.ensureSession();
    expect(renewed).toHaveBeenCalledTimes(1);
    off();
    api.replaceSession({ accessToken: "x", refreshToken: "ref-x", expiresAt: NOW_S - 10, userId: "u9" });
    await api.ensureSession();
    expect(renewed).toHaveBeenCalledTimes(1);
  });

  it("starts over with a new anonymous sign-in when the refresh token is refused", async () => {
    const storage = memoryStorage({ [attendeeSessionKey(backend)]: expired });
    const { fn, calls } = scriptedFetch((path) => {
      if (path.startsWith("/auth/v1/token")) return json({ error: "invalid_grant" }, 400);
      if (path === "/auth/v1/signup") return json(authBody("fresh", "u2"));
      return json({}, 404);
    });
    const api = createAttendeeApi(backend, { fetch: fn, storage, now });

    expect((await api.ensureSession()).userId).toBe("u2");
    expect(calls.map((c) => c.path.split("?")[0])).toEqual(["/auth/v1/token", "/auth/v1/signup"]);
    expect(stored(storage)).toMatchObject({ userId: "u2" });
  });

  it("starts over when the refresh answers 200 without a usable session", async () => {
    const storage = memoryStorage({ [attendeeSessionKey(backend)]: expired });
    const { fn } = scriptedFetch((path) => {
      if (path.startsWith("/auth/v1/token")) return json({ access_token: "only-this" });
      if (path === "/auth/v1/signup") return json(authBody("fresh", "u3"));
      return json({}, 404);
    });
    const api = createAttendeeApi(backend, { fetch: fn, storage, now });
    expect((await api.ensureSession()).userId).toBe("u3");
  });

  it("reports a network failure during refresh as a connection error and keeps the stored session", async () => {
    const storage = memoryStorage({ [attendeeSessionKey(backend)]: expired });
    const fn = vi.fn(() => Promise.reject(new TypeError("offline"))) as unknown as typeof fetch;
    const api = createAttendeeApi(backend, { fetch: fn, storage, now });

    const error = await api.ensureSession().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AttendeeApiError);
    expect(error).toMatchObject({ status: 0, message: "No connection." });
    expect(stored(storage)).toMatchObject({ userId: "u1" });
  });

  it.each([
    ["429", () => json({ msg: "Too many requests" }, 429), 429],
    ["503", () => new Response("<html>Service Unavailable</html>", { status: 503 }), 503],
    ["502", () => json({ message: "An invalid response was received from the upstream server" }, 502), 502],
    ["400 without an invalid-grant error", () => json({ error_code: "validation_failed", msg: "x" }, 400), 400],
  ])("keeps the session (and its bookmarks) when the refresh fails transiently: %s (SEC-APP-6)", async (_name, answer, status) => {
    const storage = memoryStorage({ [attendeeSessionKey(backend)]: expired });
    const { fn, calls } = scriptedFetch(answer);
    const api = createAttendeeApi(backend, { fetch: fn, storage, now });

    await expect(api.ensureSession()).rejects.toMatchObject({ status });
    // No new anonymous user: the bookmarks and subscription stay under u1.
    expect(calls.map((c) => c.path.split("?")[0])).toEqual(["/auth/v1/token"]);
    expect(stored(storage)).toMatchObject({ userId: "u1", refreshToken: "ref-old" });
    expect(api.session).toMatchObject({ userId: "u1" });
  });

  it("shares one refresh between concurrent calls (single-flight)", async () => {
    const storage = memoryStorage({ [attendeeSessionKey(backend)]: expired });
    const { fn, calls } = scriptedFetch(async (path) => {
      await Promise.resolve();
      if (path.startsWith("/auth/v1/token")) return json(authBody("renewed", "u1"));
      return json([]);
    });
    const api = createAttendeeApi(backend, { fetch: fn, storage, now });

    const sessions = await Promise.all([api.ensureSession(), api.ensureSession(), api.listBookmarks().then(() => api.ensureSession())]);
    expect(sessions.map((s) => s.accessToken)).toEqual(["renewed", "renewed", "renewed"]);
    expect(calls.filter((c) => c.path.startsWith("/auth/v1/token"))).toHaveLength(1);
  });

  it("creates one anonymous user for concurrent first calls", async () => {
    const { fn, calls } = scriptedFetch(async (path) => {
      await Promise.resolve();
      if (path === "/auth/v1/signup") return json(authBody("first", "u9"));
      return json([]);
    });
    const api = createAttendeeApi(backend, { fetch: fn, storage: memoryStorage(), now });

    const [a, b] = await Promise.all([api.ensureSession(), api.ensureSession()]);
    expect(a.userId).toBe("u9");
    expect(b.userId).toBe("u9");
    expect(calls.filter((c) => c.path === "/auth/v1/signup")).toHaveLength(1);
  });
});

describe("attendee api: removing a subscription", () => {
  it("deletes by endpoint (URL-encoded) with the attendee token", async () => {
    const { fn, calls } = scriptedFetch((path) => (path === "/auth/v1/signup" ? json(authBody("tok", "u")) : new Response(null, { status: 204 })));
    const api = createAttendeeApi(backend, { fetch: fn, storage: memoryStorage(), now });

    await api.removePushSubscription("https://push.example/a b?x=1");

    expect(calls[1]).toMatchObject({
      method: "DELETE",
      auth: "Bearer tok",
      path: `/rest/v1/push_subscriptions?endpoint=eq.${encodeURIComponent("https://push.example/a b?x=1")}`,
    });
  });

  it("throws an AttendeeApiError carrying the status when the delete fails", async () => {
    const { fn } = scriptedFetch((path) => (path === "/auth/v1/signup" ? json(authBody("tok", "u")) : json({ message: "boom" }, 500)));
    const api = createAttendeeApi(backend, { fetch: fn, storage: memoryStorage(), now });

    const error = await api.removePushSubscription(sub.endpoint).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AttendeeApiError);
    expect(error).toMatchObject({ status: 500, message: "Could not remove the subscription." });
  });

  it("falls back to a generic message when a failed registration has no error body", async () => {
    const { fn } = scriptedFetch((path) => (path === "/auth/v1/signup" ? json(authBody("tok", "u")) : new Response("plain text", { status: 503 })));
    const api = createAttendeeApi(backend, { fetch: fn, storage: memoryStorage(), now });
    await expect(api.registerPushSubscription(sub)).rejects.toMatchObject({ status: 503, message: "Could not save the subscription." });
  });
});

describe("attendee api: corrupted or unavailable storage", () => {
  const cases: [string, string][] = [
    ["not JSON", "{not json"],
    ["a JSON null", "null"],
    ["missing fields", JSON.stringify({ accessToken: "a" })],
    ["wrong field types", JSON.stringify({ accessToken: 1, refreshToken: 2, userId: 3 })],
  ];

  it.each(cases)("ignores a stored session that is %s and signs in fresh", async (_label, raw) => {
    const storage = memoryStorage({ [attendeeSessionKey(backend)]: raw });
    const { fn, calls } = scriptedFetch((path) => (path === "/auth/v1/signup" ? json(authBody("fresh", "u")) : json({}, 404)));
    const api = createAttendeeApi(backend, { fetch: fn, storage, now });

    expect(api.session).toBeNull();
    expect((await api.ensureSession()).userId).toBe("u");
    expect(calls.map((c) => c.path)).toEqual(["/auth/v1/signup"]);
    // The corrupted value was overwritten with a valid session.
    expect(stored(storage)).toMatchObject({ userId: "u" });
  });

  it("treats a missing expiry as already expired and refreshes", async () => {
    const storage = memoryStorage({ [attendeeSessionKey(backend)]: JSON.stringify({ accessToken: "a", refreshToken: "r", userId: "u1" }) });
    const { fn, calls } = scriptedFetch(() => json(authBody("renewed", "u1")));
    await createAttendeeApi(backend, { fetch: fn, storage, now }).ensureSession();
    expect(calls[0]?.path).toContain("grant_type=refresh_token");
  });

  it("keeps working for the page when storage throws on read and write (private mode)", async () => {
    const throwing = {
      getItem: () => { throw new Error("denied"); },
      setItem: () => { throw new Error("quota"); },
      removeItem: () => { throw new Error("denied"); },
    };
    const { fn, calls } = scriptedFetch((path) => (path === "/auth/v1/signup" ? json(authBody("tok", "u")) : new Response(null, { status: 204 })));
    const api = createAttendeeApi(backend, { fetch: fn, storage: throwing, now });

    await expect(api.registerPushSubscription(sub)).resolves.toBe("u");
    await api.registerPushSubscription(sub);
    // One sign-in only: the session lives in memory for the page.
    expect(calls.filter((c) => c.path === "/auth/v1/signup")).toHaveLength(1);
    expect(api.session?.userId).toBe("u");
  });

  it("keeps one session per festival project", () => {
    expect(attendeeSessionKey(backend)).toBe("sdc-attendee-session:abcdefghijklmnopqrst.supabase.co");
    expect(attendeeSessionKey({ url: "not a url", anonKey: "k" })).toBe("sdc-attendee-session:not a url");
  });
});
