import { describe, expect, it, vi } from "vitest";
import {
  BACKEND_TIMEOUT_MS,
  EMAIL_RE,
  LOGOUT_PATH,
  TOKEN_REFRESH_SKEW_SECONDS,
  classifyRefreshAnswer,
  createBackendCall,
  gotrueMessage,
  projectKey,
  singleFlight,
  isTokenFresh,
  loadStoredSession,
  parseTokenAnswer,
  readBody,
  refreshTokenRequest,
  saveStoredSession,
} from "../app-backend-client";
import type { StorageLike } from "@/lib/storage";

const backend = { url: "https://abcdefghijklmnopqrst.supabase.co", anonKey: "sb_publishable_anon" };
const NOW = 1_700_000_000_000;
const now = () => NOW;
const nowSeconds = Math.floor(NOW / 1000);

function memoryStorage(initial: Record<string, string> = {}): StorageLike & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => { data.set(k, v); },
    removeItem: (k) => { data.delete(k); },
  };
}

describe("classifyRefreshAnswer (SEC-APP-6)", () => {
  it("treats only a 400/401 invalid-grant style answer as a revoked session", () => {
    expect(classifyRefreshAnswer(200, { access_token: "a" })).toBe("ok");
    expect(classifyRefreshAnswer(400, { error: "invalid_grant", error_description: "Invalid Refresh Token: Already Used" })).toBe("revoked");
    expect(classifyRefreshAnswer(400, { code: 400, error_code: "refresh_token_not_found", msg: "Invalid Refresh Token: Refresh Token Not Found" })).toBe("revoked");
    expect(classifyRefreshAnswer(400, { error_code: "refresh_token_already_used" })).toBe("revoked");
    expect(classifyRefreshAnswer(401, { error_code: "session_not_found" })).toBe("revoked");
    expect(classifyRefreshAnswer(403, { error_code: "user_banned" })).toBe("unavailable");
    expect(classifyRefreshAnswer(400, { msg: "Invalid Refresh Token: Refresh Token Not Found" })).toBe("revoked");
  });

  it("keeps the session on rate limits, server errors, gateway pages and unrecognised 4xx", () => {
    for (const status of [0, 408, 429, 500, 502, 503, 504, 520]) expect(classifyRefreshAnswer(status, { error: "invalid_grant" })).toBe("unavailable");
    expect(classifyRefreshAnswer(400, { error_code: "validation_failed", msg: "refresh_token required" })).toBe("unavailable");
    expect(classifyRefreshAnswer(401, { message: "Invalid API key" })).toBe("unavailable");
    expect(classifyRefreshAnswer(401, "<html>Unauthorized</html>")).toBe("unavailable");
    expect(classifyRefreshAnswer(400, null)).toBe("unavailable");
  });
});

describe("singleFlight", () => {
  it("shares one in-flight run between concurrent callers and starts a new run once it settled", async () => {
    let runs = 0;
    let release: (value: number) => void = () => undefined;
    const task = singleFlight(() => {
      runs += 1;
      return new Promise<number>((resolve) => { release = resolve; });
    });
    const a = task();
    const b = task();
    expect(a).toBe(b);
    release(7);
    await expect(Promise.all([a, b])).resolves.toEqual([7, 7]);
    expect(runs).toBe(1);
    const c = task();
    expect(c).not.toBe(a);
    release(8);
    await expect(c).resolves.toBe(8);
    expect(runs).toBe(2);
  });

  it("lets every waiter see a failure, then retries on the next call", async () => {
    let runs = 0;
    const task = singleFlight(() => {
      runs += 1;
      return runs === 1 ? Promise.reject(new Error("busy")) : Promise.resolve("ok");
    });
    await expect(Promise.all([task(), task()])).rejects.toThrow("busy");
    await expect(task()).resolves.toBe("ok");
    expect(runs).toBe(2);
  });
});

describe("readBody", () => {
  it("parses JSON, keeps non-JSON text and answers null for an empty body", async () => {
    expect(await readBody(new Response('{"a":1}'))).toEqual({ a: 1 });
    expect(await readBody(new Response("not json"))).toBe("not json");
    expect(await readBody(new Response(""))).toBeNull();
  });
});

describe("isTokenFresh (the 60 s refresh skew)", () => {
  it("is fresh only when strictly more than the skew remains", () => {
    expect(TOKEN_REFRESH_SKEW_SECONDS).toBe(60);
    expect(isTokenFresh(nowSeconds + 61, now)).toBe(true);
    expect(isTokenFresh(nowSeconds + 60, now)).toBe(false);
    expect(isTokenFresh(nowSeconds + 59, now)).toBe(false);
    expect(isTokenFresh(0, now)).toBe(false);
  });
});

describe("parseTokenAnswer", () => {
  it("takes the absolute expires_at when given, else now + expires_in, else one hour", () => {
    expect(parseTokenAnswer({ access_token: "a", refresh_token: "r", expires_at: 123, expires_in: 9 }, now)?.expiresAt).toBe(123);
    expect(parseTokenAnswer({ access_token: "a", refresh_token: "r", expires_in: 90 }, now)?.expiresAt).toBe(nowSeconds + 90);
    expect(parseTokenAnswer({ access_token: "a", refresh_token: "r" }, now)?.expiresAt).toBe(nowSeconds + 3600);
  });

  it("returns the raw user object (empty when absent) and refuses an answer without a token pair", () => {
    expect(parseTokenAnswer({ access_token: "a", refresh_token: "r", user: { id: "u1", email: "x@y.z" } }, now)).toEqual({
      accessToken: "a",
      refreshToken: "r",
      expiresAt: nowSeconds + 3600,
      user: { id: "u1", email: "x@y.z" },
    });
    expect(parseTokenAnswer({ access_token: "a", refresh_token: "r" }, now)?.user).toEqual({});
    expect(parseTokenAnswer({ access_token: "a" }, now)).toBeNull();
    expect(parseTokenAnswer({ refresh_token: "r" }, now)).toBeNull();
    expect(parseTokenAnswer("nope", now)).toBeNull();
    expect(parseTokenAnswer(null, now)).toBeNull();
  });
});

describe("stored session codec", () => {
  it("round-trips a session under its identity field and forgets it on null", () => {
    const storage = memoryStorage();
    const session = { accessToken: "a", refreshToken: "r", expiresAt: 500, email: "o@f.test" };
    saveStoredSession("k", session, storage);
    expect(loadStoredSession("k", "email", storage)).toEqual(session);
    saveStoredSession("k", null, storage);
    expect(storage.data.has("k")).toBe(false);
    expect(loadStoredSession("k", "email", storage)).toBeNull();
  });

  it("refuses corrupt JSON, a missing token, or a missing/foreign identity field", () => {
    expect(loadStoredSession("k", "userId", memoryStorage({ k: "{oops" }))).toBeNull();
    expect(loadStoredSession("k", "userId", memoryStorage({ k: JSON.stringify({ accessToken: "a", userId: "u" }) }))).toBeNull();
    expect(loadStoredSession("k", "userId", memoryStorage({ k: JSON.stringify({ accessToken: "a", refreshToken: "r", email: "e" }) }))).toBeNull();
  });

  it("reads a missing or non-numeric expiry as 0 (already expired)", () => {
    const raw = JSON.stringify({ accessToken: "a", refreshToken: "r", userId: "u", expiresAt: "soon" });
    expect(loadStoredSession("k", "userId", memoryStorage({ k: raw }))?.expiresAt).toBe(0);
  });

  it("never throws when storage is unavailable or broken", () => {
    const boom = () => { throw new Error("denied"); };
    const broken: StorageLike = { getItem: boom, setItem: boom, removeItem: boom };
    expect(loadStoredSession("k", "email", broken)).toBeNull();
    expect(loadStoredSession("k", "email", null)).toBeNull();
    expect(() => { saveStoredSession("k", { accessToken: "a", refreshToken: "r", expiresAt: 1 }, broken); }).not.toThrow();
    expect(() => { saveStoredSession("k", null, broken); }).not.toThrow();
    expect(() => { saveStoredSession("k", null, null); }).not.toThrow();
  });
});

describe("refreshTokenRequest", () => {
  it("is the GoTrue refresh-token grant", () => {
    const { path, init } = refreshTokenRequest("rt-1");
    expect(path).toBe("/auth/v1/token?grant_type=refresh_token");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body ?? "")).toEqual({ refresh_token: "rt-1" });
  });
});

describe("createBackendCall", () => {
  it("sends the anon key, a JSON content type for bodies only, and a 15 s abort signal", async () => {
    const seen: { url: string; init: RequestInit }[] = [];
    const doFetch = vi.fn(async (url: string, init?: RequestInit) => {
      seen.push({ url, init: init ?? {} });
      return new Response('{"ok":true}', { status: 201, headers: { "x-n": "1" } });
    });
    const call = createBackendCall(backend, { fetch: doFetch as unknown as typeof fetch }, () => new Error("offline"));

    const result = await call("/rest/v1/x", { method: "POST", body: "{}", headers: { Prefer: "return=minimal" } });
    expect(result.status).toBe(201);
    expect(result.body).toEqual({ ok: true });
    expect(result.headers.get("x-n")).toBe("1");
    expect(seen[0]?.url).toBe(`${backend.url}/rest/v1/x`);
    expect(seen[0]?.init.headers).toEqual({ apikey: backend.anonKey, Accept: "application/json", Prefer: "return=minimal", "Content-Type": "application/json" });
    expect(seen[0]?.init.signal).toBeInstanceOf(AbortSignal);

    await call("/rest/v1/y");
    expect((seen[1]?.init.headers as Record<string, string>)["Content-Type"]).toBeUndefined();

    await call("/rest/v1/z", { method: "POST", body: "x", headers: { "Content-Type": "text/plain" } });
    expect((seen[2]?.init.headers as Record<string, string>)["Content-Type"]).toBe("text/plain");
    expect(BACKEND_TIMEOUT_MS).toBe(15000);
  });

  it("throws the facade's own error when the project cannot be reached, and does not throw on HTTP errors", async () => {
    class Offline extends Error {}
    const failing = createBackendCall(backend, { fetch: (() => Promise.reject(new TypeError("fetch failed"))) as unknown as typeof fetch }, () => new Offline("down"));
    await expect(failing("/x")).rejects.toBeInstanceOf(Offline);

    const refused = createBackendCall(backend, { fetch: (async () => new Response("denied", { status: 403 })) as unknown as typeof fetch }, () => new Offline("down"));
    await expect(refused("/x")).resolves.toMatchObject({ status: 403, body: "denied" });
  });
});

describe("GoTrue facts the facades share", () => {
  it("projectKey scopes a key to the project host and keeps an unparsable address raw", () => {
    expect(projectKey("sdc-attendee-session", backend)).toBe("sdc-attendee-session:abcdefghijklmnopqrst.supabase.co");
    expect(projectKey("sdc-inbox-read", { url: "https://abc.supabase.co/rest/v1?x=1" })).toBe("sdc-inbox-read:abc.supabase.co");
    expect(projectKey("sdc-inbox-read", { url: "not a url" })).toBe("sdc-inbox-read:not a url");
  });

  it("gotrueMessage picks the first non-empty message and only the extra keys it is told to", () => {
    expect(gotrueMessage({ msg: "a", message: "b" })).toBe("a");
    expect(gotrueMessage({ msg: "", message: "b" })).toBe("b");
    expect(gotrueMessage({ error_description: "c" })).toBe("c");
    expect(gotrueMessage({ error: "d", details: "e" })).toBeUndefined();
    expect(gotrueMessage({ error: "d", details: "e" }, ["error", "details"])).toBe("d");
    expect(gotrueMessage({ msg: 5 })).toBeUndefined();
    for (const bad of [null, undefined, "text", 3]) expect(gotrueMessage(bad)).toBeUndefined();
  });

  it("EMAIL_RE and LOGOUT_PATH are the one shape and the one sign-out path", () => {
    expect(EMAIL_RE.test("a@b.co")).toBe(true);
    for (const bad of ["a@b", "a b@c.d", "@b.co", "a@@b.co", ""]) expect(EMAIL_RE.test(bad)).toBe(false);
    expect(LOGOUT_PATH).toBe("/auth/v1/logout?scope=local");
  });
});
