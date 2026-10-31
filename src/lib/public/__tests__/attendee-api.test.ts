import { describe, expect, it, vi } from "vitest";
import { applicationServerKey, attendeeSessionKey, createAttendeeApi } from "../attendee-api";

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

    await api.registerPushSubscription({ endpoint: "https://push.example/x", keys: { p256dh: "p", auth: "a" } }, "UA");
    expect(calls.map((c) => c.url.replace(backend.url, ""))).toEqual(["/auth/v1/signup", "/rest/v1/rpc/register_push_subscription"]);
    const signup = calls[0]?.init?.headers as Record<string, string>;
    expect(signup.apikey).toBe("sb_publishable_anon");
    const register = calls[1]?.init;
    expect((register?.headers as Record<string, string>).Authorization).toBe("Bearer tok");
    expect(JSON.parse(register?.body as string)).toEqual({ p_endpoint: "https://push.example/x", p_p256dh: "p", p_auth: "a", p_user_agent: "UA" });
    expect(storage.map.get(attendeeSessionKey(backend))).toContain('"userId":"u1"');

    // Second call reuses the session: no new sign-up.
    await api.registerPushSubscription({ endpoint: "https://push.example/x", keys: { p256dh: "p", auth: "a" } });
    expect(calls.filter((c) => c.url.endsWith("/auth/v1/signup"))).toHaveLength(1);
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
    await expect(api2.removePushSubscription("https://push.example/x")).resolves.toBeUndefined();
  });

  it("surfaces a failed registration and a project without anonymous sign-ins", async () => {
    const fetchFn = vi.fn(async (input: string | URL | Request) => {
      const url = href(input);
      if (url.endsWith("/auth/v1/signup")) return json({ msg: "Anonymous sign-ins are disabled" }, 422);
      return json({}, 404);
    }) as unknown as typeof fetch;
    const api = createAttendeeApi(backend, { fetch: fetchFn, storage: memoryStorage() });
    await expect(api.registerPushSubscription({ endpoint: "https://push.example/x", keys: { p256dh: "p", auth: "a" } })).rejects.toMatchObject({ status: 422 });
  });

  it("decodes the VAPID public key into the bytes PushManager wants", () => {
    const key = applicationServerKey("BAECAw"); // 0x04 0x01 0x02 0x03, base64url without padding
    expect([...key]).toEqual([4, 1, 2, 3]);
    expect(key.buffer).toBeInstanceOf(ArrayBuffer);
  });
});
