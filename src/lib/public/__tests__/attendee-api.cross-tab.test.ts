import { afterEach, describe, expect, it, vi } from "vitest";
import {
  PUSH_AUTH_MAX,
  PUSH_P256DH_MAX,
  SESSION_LOCK_WAIT_MS,
  SessionChangedError,
  attendeeSessionKey,
  createAttendeeApi,
  type AttendeeSession,
  type SessionLocks,
} from "../attendee-api";
import { BOOKMARK_BASELINE_PREFIX, clearDeviceBookmarks, mergeBookmarks } from "../bookmark-sync";

/**
 * Cross-tab session coherence of the attendee client (SEC-APP-4) and the identity-pinned calls
 * the bookmark sync runs on (ARCH-SCHED-1/-3). Two "tabs" are two clients over ONE storage; a
 * write in one dispatches a `storage` event in the others (as browsers do), unless the test
 * turns delivery off to prove the re-read on use.
 */
const backend = { url: "https://abcdefghijklmnopqrst.supabase.co", anonKey: "sb_publishable_anon" };
const KEY = attendeeSessionKey(backend);
const NOW_S = 1_000_000;
const now = () => NOW_S * 1000;

const href = (input: string | URL | Request): string => (typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url);
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** A GoTrue-shaped access token: only the payload matters here. */
function jwt(payload: Record<string, unknown>): string {
  const part = btoa(JSON.stringify(payload)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `h.${part}.s`;
}

const session = (over: Partial<AttendeeSession> = {}): AttendeeSession => ({
  accessToken: jwt({ sub: "anon-1", is_anonymous: true }),
  refreshToken: "r",
  expiresAt: NOW_S + 3600,
  userId: "anon-1",
  ...over,
});
const ACCOUNT = session({ accessToken: jwt({ sub: "acc-1", is_anonymous: false }), refreshToken: "acc-r", userId: "acc-1" });

/** One localStorage shared by every tab; `deliver` = whether other tabs hear `storage` events. */
function sharedStorage(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial));
  const tabs: EventTarget[] = [];
  const state = { deliver: true, failWrites: false };
  const notify = (self: EventTarget, key: string, newValue: string | null) => {
    if (!state.deliver) return;
    for (const tab of tabs) if (tab !== self) tab.dispatchEvent(new StorageEvent("storage", { key, newValue }));
  };
  const tab = () => {
    const events = new EventTarget();
    tabs.push(events);
    const storage = {
      get length() {
        return map.size;
      },
      key: (i: number) => [...map.keys()][i] ?? null,
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        if (state.failWrites) throw new Error("quota");
        map.set(k, v);
        notify(events, k, v);
      },
      removeItem: (k: string) => {
        map.delete(k);
        notify(events, k, null);
      },
    };
    return { storage, storageEvents: events as unknown as Pick<Window, "addEventListener"> };
  };
  return { map, tab, state };
}

/** Web Locks for tests: one queue per name, shared by every tab. */
function sharedLocks(): SessionLocks {
  const queues = new Map<string, Promise<unknown>>();
  return {
    request<T>(name: string, _options: { signal?: AbortSignal }, callback: () => Promise<T>): Promise<T> {
      const previous = queues.get(name) ?? Promise.resolve();
      const run = previous.then(() => callback());
      queues.set(name, run.catch(() => undefined));
      return run;
    },
  };
}

interface Recorded { path: string; body?: string; auth?: string }

/** GoTrue + PostgREST: a refresh token works ONCE (reuse = revoked), sign-ups create anon users. */
function project(override?: (path: string, init: RequestInit | undefined) => Response | undefined) {
  const calls: Recorded[] = [];
  const spent = new Set<string>();
  let renewals = 0;
  let signups = 0;
  const fn = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const path = href(input).replace(backend.url, "");
    const headers = (init?.headers ?? {}) as Record<string, string>;
    calls.push({ path, body: init?.body as string | undefined, auth: headers.Authorization });
    const overridden = override?.(path, init);
    if (overridden) return overridden;
    if (path.startsWith("/auth/v1/token")) {
      const token = (JSON.parse(init?.body as string) as { refresh_token: string }).refresh_token;
      if (spent.has(token)) return json({ error: "invalid_grant", error_code: "refresh_token_already_used" }, 400);
      spent.add(token);
      renewals += 1;
      const user = token.startsWith("acc") ? "acc-1" : "anon-1";
      return json({ access_token: jwt({ sub: user, is_anonymous: user !== "acc-1", n: renewals }), refresh_token: `${token}+${String(renewals)}`, expires_in: 3600, user: { id: user } });
    }
    if (path === "/auth/v1/signup") {
      signups += 1;
      return json({ access_token: jwt({ sub: `anon-new-${String(signups)}`, is_anonymous: true }), refresh_token: `new-${String(signups)}`, expires_in: 3600, user: { id: `anon-new-${String(signups)}` } });
    }
    if (path.startsWith("/rest/v1/bookmarks")) return init?.method === "POST" || init?.method === "DELETE" ? new Response(null, { status: 201 }) : json([]);
    return json({}, 404);
  }) as unknown as typeof fetch;
  return { fn, calls, paths: () => calls.map((c) => c.path.split("?")[0]) };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("attendee api across tabs (SEC-APP-4)", () => {
  it("a tab still holding the anonymous session adopts the account another tab signed in, and never overwrites it", async () => {
    // The installed app (tab A) was in the background with an about-to-expire anonymous session.
    const shared = sharedStorage({ [KEY]: JSON.stringify(session({ expiresAt: NOW_S + 30 })) });
    shared.state.deliver = false; // a frozen background tab may miss the event: the re-read on use must catch it
    const { fn, paths } = project();
    const a = createAttendeeApi(backend, { fetch: fn, now, locks: null, ...shared.tab() });
    const b = createAttendeeApi(backend, { fetch: fn, now, locks: null, ...shared.tab() });
    const identities = vi.fn();
    a.onSessionChange(identities);

    b.replaceSession(ACCOUNT); // the tab the sign-in link opened

    const used = await a.ensureSession();
    expect(used.userId).toBe("acc-1");
    expect(a.session?.userId).toBe("acc-1");
    expect(identities).toHaveBeenCalledWith(expect.objectContaining({ userId: "acc-1" }), expect.objectContaining({ userId: "anon-1" }));
    // No refresh of the stale anonymous session ran, so the stored account survives a reload.
    expect(paths()).toEqual([]);
    expect(JSON.parse(shared.map.get(KEY) ?? "{}")).toMatchObject({ userId: "acc-1", refreshToken: "acc-r" });
  });

  it("follows another tab's sign-in and sign-out at once through storage events", () => {
    const shared = sharedStorage({ [KEY]: JSON.stringify(session()) });
    const { fn } = project();
    const a = createAttendeeApi(backend, { fetch: fn, now, locks: null, ...shared.tab() });
    const b = createAttendeeApi(backend, { fetch: fn, now, locks: null, ...shared.tab() });
    const identities = vi.fn();
    a.onSessionChange(identities);
    b.replaceSession(ACCOUNT);
    expect(a.session?.userId).toBe("acc-1");
    b.replaceSession(null);
    expect(a.session).toBeNull();
    expect(identities.mock.calls.map(([next]) => (next as AttendeeSession | null)?.userId ?? null)).toEqual(["acc-1", null]);
    // Another key changing is no reason to re-read.
    shared.map.set(KEY, JSON.stringify(ACCOUNT));
    shared.tab().storage.setItem("unrelated", "x");
    expect(a.session).toBeNull();
  });

  it("two tabs renewing the same session spend its single-use refresh token ONCE (lock + re-read)", async () => {
    const shared = sharedStorage({ [KEY]: JSON.stringify(session({ expiresAt: NOW_S - 10 })) });
    shared.state.deliver = false;
    const locks = sharedLocks();
    const { fn, paths } = project();
    const a = createAttendeeApi(backend, { fetch: fn, now, locks, ...shared.tab() });
    const b = createAttendeeApi(backend, { fetch: fn, now, locks, ...shared.tab() });

    const [fromA, fromB] = await Promise.all([a.ensureSession(), b.ensureSession()]);

    expect(paths()).toEqual(["/auth/v1/token"]);
    expect(fromA.refreshToken).toBe("r+1");
    expect(fromB.refreshToken).toBe("r+1");
    // Same attendee in both tabs: nobody was reset to a new anonymous user by GoTrue's reuse detection.
    expect(fromB.userId).toBe("anon-1");
  });

  it("without a lock manager the same race still re-reads first, and only a real revocation starts over", async () => {
    const shared = sharedStorage({ [KEY]: JSON.stringify(session({ expiresAt: NOW_S - 10 })) });
    const { fn, paths } = project();
    const a = createAttendeeApi(backend, { fetch: fn, now, locks: null, ...shared.tab() });
    const b = createAttendeeApi(backend, { fetch: fn, now, locks: null, ...shared.tab() });
    await a.ensureSession();
    // B starts after A stored the renewal: it adopts it instead of spending "r" again.
    expect((await b.ensureSession()).refreshToken).toBe("r+1");
    expect(paths()).toEqual(["/auth/v1/token"]);
  });

  it("a write that failed (storage full) is not mistaken for another tab's change", async () => {
    const shared = sharedStorage({ [KEY]: JSON.stringify(session({ expiresAt: NOW_S - 10 })) });
    const { fn, paths } = project();
    const a = createAttendeeApi(backend, { fetch: fn, now, locks: null, ...shared.tab() });
    shared.state.failWrites = true;
    expect((await a.ensureSession()).refreshToken).toBe("r+1");
    // The stored (older) value is what this tab could not overwrite, not news from another tab.
    expect((await a.ensureSession()).refreshToken).toBe("r+1");
    expect(paths()).toEqual(["/auth/v1/token"]);
  });

  it("goes on without the lock when another tab holds it too long (a frozen tab)", async () => {
    vi.useFakeTimers();
    const shared = sharedStorage();
    const stuck: SessionLocks = {
      request: (_name, options) => new Promise((_resolve, reject) => {
        options.signal?.addEventListener("abort", () => { reject(new DOMException("aborted", "AbortError")); });
      }),
    };
    const { fn, paths } = project();
    const a = createAttendeeApi(backend, { fetch: fn, now, locks: stuck, ...shared.tab() });
    const pending = a.ensureSession();
    await vi.advanceTimersByTimeAsync(SESSION_LOCK_WAIT_MS - 1);
    expect(paths()).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect((await pending).userId).toBe("anon-new-1");
  });
});

describe("pinned calls (ARCH-SCHED-1/-3)", () => {
  it("act for the identity they were pinned to, and throw instead of signing in anonymously once it is gone", async () => {
    const shared = sharedStorage({ [KEY]: JSON.stringify(ACCOUNT) });
    const { fn, paths, calls } = project();
    const api = createAttendeeApi(backend, { fetch: fn, now, locks: null, ...shared.tab() });
    const pinned = api.pin();
    expect(pinned).toMatchObject({ userId: "acc-1", anonymous: false });
    await pinned?.addBookmarks(["sec/s1"]);
    expect(calls.at(-1)?.auth).toBe("Bearer " + ACCOUNT.accessToken);

    api.replaceSession(null); // signed out while a sync was running
    expect(pinned?.session).toBeNull();
    await expect(pinned?.addBookmarks(["sec/s2"])).rejects.toBeInstanceOf(SessionChangedError);
    await expect(pinned?.listBookmarks()).rejects.toBeInstanceOf(SessionChangedError);
    expect(paths()).toEqual(["/rest/v1/bookmarks"]);
  });

  it("an older pin stays dead even when the same account signs in again", async () => {
    const shared = sharedStorage({ [KEY]: JSON.stringify(ACCOUNT) });
    const { fn } = project();
    const api = createAttendeeApi(backend, { fetch: fn, now, locks: null, ...shared.tab() });
    const pinned = api.pin();
    api.replaceSession(null);
    api.replaceSession({ ...ACCOUNT, refreshToken: "acc-r2" });
    expect(pinned?.session).toBeNull();
    await expect(pinned?.removeBookmarks(["sec/s1"])).rejects.toBeInstanceOf(SessionChangedError);
    expect(api.pin()?.session?.userId).toBe("acc-1");
  });

  it("follow a token refresh of the same identity, and another tab's sign-out", async () => {
    const shared = sharedStorage({ [KEY]: JSON.stringify(session({ expiresAt: NOW_S - 10 })) });
    const { fn, paths } = project();
    const a = createAttendeeApi(backend, { fetch: fn, now, locks: null, ...shared.tab() });
    const b = createAttendeeApi(backend, { fetch: fn, now, locks: null, ...shared.tab() });
    const pinned = a.pin();
    expect(pinned?.anonymous).toBe(true);
    await pinned?.listBookmarks();
    expect(paths()).toEqual(["/auth/v1/token", "/rest/v1/bookmarks"]);
    b.replaceSession(null);
    await expect(pinned?.clearBookmarks()).rejects.toBeInstanceOf(SessionChangedError);
  });

  it("a sign-out in another tab stops a running merge even before its storage event arrives (ARCH-SCHED-1)", async () => {
    const shared = sharedStorage({ [KEY]: JSON.stringify(ACCOUNT), "schedule-bookmarks:sec": JSON.stringify(["mine"]) });
    shared.state.deliver = false; // tab B's storage events are late: only the re-read can notice
    const tabA = shared.tab();
    const tabB = shared.tab();
    const hook: { signOutInA?: () => void } = {};
    const { fn, paths } = project((path, init) => {
      if (!path.startsWith("/rest/v1/bookmarks") || (init?.method ?? "GET") !== "GET") return undefined;
      // Tab A signs out (as attendee-account's signOut: device cleared, then the session) while B's read is in flight.
      hook.signOutInA?.();
      return json([{ session_id: "sec/theirs" }, { session_id: "sec/mine" }]);
    });
    const a = createAttendeeApi(backend, { fetch: fn, now, locks: null, ...tabA });
    const b = createAttendeeApi(backend, { fetch: fn, now, locks: null, ...tabB });
    hook.signOutInA = () => {
      hook.signOutInA = undefined;
      clearDeviceBookmarks(tabA.storage);
      a.replaceSession(null);
    };
    const pinned = b.pin();
    if (!pinned) throw new Error("no session");

    await expect(mergeBookmarks(pinned, tabB.storage, "acc-1")).rejects.toBeInstanceOf(SessionChangedError);

    // The cleared phone stays clear: no other device's bookmark written back, no baseline re-created.
    expect(shared.map.has("schedule-bookmarks:sec")).toBe(false);
    expect(shared.map.has(BOOKMARK_BASELINE_PREFIX + "acc-1")).toBe(false);
    expect(paths()).toEqual(["/rest/v1/bookmarks"]);
    // The pinned session reads null at once, the event still undelivered.
    expect(pinned.session).toBeNull();
  });

  it("the pinned session getter follows another tab's sign-out without its storage event", () => {
    const shared = sharedStorage({ [KEY]: JSON.stringify(ACCOUNT) });
    shared.state.deliver = false;
    const { fn } = project();
    const a = createAttendeeApi(backend, { fetch: fn, now, locks: null, ...shared.tab() });
    const b = createAttendeeApi(backend, { fetch: fn, now, locks: null, ...shared.tab() });
    const pinned = b.pin();
    expect(pinned?.session?.userId).toBe("acc-1");
    a.replaceSession(null);
    expect(pinned?.session).toBeNull();
  });

  it("a 401 renews the pinned identity once and retries with the new token (TEST-REGR-2)", async () => {
    const shared = sharedStorage({ [KEY]: JSON.stringify(ACCOUNT) });
    let rejected = false;
    const { fn, paths, calls } = project((path) => {
      if (!path.startsWith("/rest/v1/bookmarks") || rejected) return undefined;
      rejected = true;
      return json({ message: "JWT expired" }, 401);
    });
    const api = createAttendeeApi(backend, { fetch: fn, now, locks: null, ...shared.tab() });
    const pinned = api.pin();
    await expect(pinned?.listBookmarks()).resolves.toEqual([]);
    expect(paths()).toEqual(["/rest/v1/bookmarks", "/auth/v1/token", "/rest/v1/bookmarks"]);
    expect(calls[0]?.auth).toBe("Bearer " + ACCOUNT.accessToken);
    expect(calls[2]?.auth).not.toBe(calls[0]?.auth);
    expect(api.session).toMatchObject({ userId: "acc-1", refreshToken: "acc-r+1" });
    expect(pinned?.session?.userId).toBe("acc-1");
  });

  it("a 401 after another tab signed out throws SessionChangedError and never signs in anonymously (TEST-REGR-2)", async () => {
    // Signed out while the call ran, and signed out while its renewal ran: neither may create an anonymous user.
    for (const when of ["call", "renewal"] as const) {
      const shared = sharedStorage({ [KEY]: JSON.stringify(ACCOUNT) });
      shared.state.deliver = false;
      const tabA = shared.tab();
      const hook: { signOut?: () => void } = {};
      const { fn, paths } = project((path) => {
        if (when === "call" && path.startsWith("/rest/v1/bookmarks")) hook.signOut?.();
        if (when === "renewal" && path.startsWith("/auth/v1/token")) hook.signOut?.();
        return path.startsWith("/rest/v1/bookmarks") ? json({ message: "JWT expired" }, 401) : undefined;
      });
      const a = createAttendeeApi(backend, { fetch: fn, now, locks: null, ...tabA });
      const b = createAttendeeApi(backend, { fetch: fn, now, locks: null, ...shared.tab() });
      hook.signOut = () => {
        hook.signOut = undefined;
        a.replaceSession(null);
      };
      const pinned = b.pin();
      await expect(pinned?.addBookmarks(["sec/s1"])).rejects.toBeInstanceOf(SessionChangedError);
      expect(paths()).not.toContain("/auth/v1/signup");
      expect(paths()).toEqual(when === "call" ? ["/rest/v1/bookmarks"] : ["/rest/v1/bookmarks", "/auth/v1/token"]);
      expect(shared.map.has(KEY)).toBe(false);
    }
  });

  it("an unreadable stored value, or the same session re-written, keeps the tab's pinned session (TEST-REGR-2)", async () => {
    const shared = sharedStorage({ [KEY]: JSON.stringify(ACCOUNT) });
    shared.state.deliver = false;
    const { fn, calls } = project();
    const api = createAttendeeApi(backend, { fetch: fn, now, locks: null, ...shared.tab() });
    const identities = vi.fn();
    api.onSessionChange(identities);
    const pinned = api.pin();
    shared.map.set(KEY, "{corrupt");
    expect(pinned?.session?.userId).toBe("acc-1");
    await pinned?.listBookmarks();
    expect(calls.at(-1)?.auth).toBe("Bearer " + ACCOUNT.accessToken);
    // Same tokens and user, another serialization (another tab re-saved it): not a change of identity.
    shared.map.set(KEY, JSON.stringify({ userId: ACCOUNT.userId, refreshToken: ACCOUNT.refreshToken, accessToken: ACCOUNT.accessToken, expiresAt: ACCOUNT.expiresAt }));
    await pinned?.listBookmarks();
    expect(pinned?.session?.userId).toBe("acc-1");
    expect(identities).not.toHaveBeenCalled();
  });

  it("is null before there is any session", () => {
    const { fn } = project();
    expect(createAttendeeApi(backend, { fetch: fn, now, locks: null, ...sharedStorage().tab() }).pin()).toBeNull();
  });
});

describe("registration", () => {
  const sub = { endpoint: "https://fcm.googleapis.com/fcm/send/x", keys: { p256dh: "p", auth: "a" } };

  it("resolves with the user it registered as (SEC-APP-3)", async () => {
    const shared = sharedStorage({ [KEY]: JSON.stringify(ACCOUNT) });
    const fn = vi.fn(async () => new Response(null, { status: 204 })) as unknown as typeof fetch;
    const api = createAttendeeApi(backend, { fetch: fn, now, locks: null, ...shared.tab() });
    await expect(api.registerPushSubscription(sub)).resolves.toBe("acc-1");
  });

  it("refuses push keys longer than the schema-12 bounds before calling", async () => {
    const fn = vi.fn() as unknown as typeof fetch;
    const api = createAttendeeApi(backend, { fetch: fn, now, locks: null, ...sharedStorage({ [KEY]: JSON.stringify(ACCOUNT) }).tab() });
    await expect(api.registerPushSubscription({ ...sub, keys: { p256dh: "p".repeat(PUSH_P256DH_MAX + 1), auth: "a" } })).rejects.toMatchObject({ status: 400 });
    await expect(api.registerPushSubscription({ ...sub, keys: { p256dh: "p", auth: "a".repeat(PUSH_AUTH_MAX + 1) } })).rejects.toMatchObject({ status: 400 });
    expect(fn).not.toHaveBeenCalled();
  });
});
