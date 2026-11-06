import { describe, expect, it, vi } from "vitest";
import { createAccountApi } from "../attendee-account";
import { attendeeSessionKey, createAttendeeApi, SessionChangedError } from "../attendee-api";
import { BOOKMARK_BASELINE_PREFIX, mergeBookmarks, reconcileBookmarks } from "../bookmark-sync";

/**
 * The bookmark sync pinned to the identity it started with (ARCH-SCHED-1, ARCH-SCHED-3 / SEC-APP-5),
 * driven through the REAL attendee and account clients over a scripted festival project that keeps
 * each user's rows apart (by the bearer token), as row-level security does.
 */
const backend = { url: "https://abcdefghijklmnopqrst.supabase.co", anonKey: "sb_publishable_anon" };
const NOW = 1_000_000;

function jwt(payload: Record<string, unknown>): string {
  const part = btoa(JSON.stringify(payload)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `h.${part}.s`;
}
const ACCOUNT = jwt({ sub: "acc-1", is_anonymous: false });
const ANON = jwt({ sub: "anon-1", is_anonymous: true });
const USER_OF: Record<string, string> = { [ACCOUNT]: "acc-1", [ANON]: "anon-1" };

/** A localStorage stand-in with the enumeration clearDeviceBookmarks needs. */
function deviceStorage(initial: Record<string, string>) {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    map,
    get length() { return map.size; },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { map.set(k, v); },
    removeItem: (k: string) => { map.delete(k); },
    clear: () => { map.clear(); },
  };
}

function project(rows: Record<string, string[]>) {
  const tables = new Map(Object.entries(rows).map(([user, keys]) => [user, new Set(keys)]));
  // May return a promise: the answer then waits for it (a sign-in that completes while a call is in flight).
  const hooks: { beforeAnswer?: (method: string, path: string) => Promise<unknown> | undefined } = {};
  const fn = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const path = url.replace(backend.url, "");
    const method = init?.method ?? "GET";
    const token = ((init?.headers ?? {}) as Record<string, string>).Authorization?.replace("Bearer ", "") ?? "";
    await hooks.beforeAnswer?.(method, path);
    if (path === "/auth/v1/signup") return Response.json({ access_token: ANON, refresh_token: "ar", expires_in: 3600, user: { id: "anon-1" } });
    if (path === "/auth/v1/verify") return Response.json({ access_token: ACCOUNT, refresh_token: "cr", expires_in: 3600, user: { id: "acc-1", email: "dancer@fest.test" } });
    if (path.startsWith("/auth/v1/logout")) return new Response(null, { status: 204 });
    if (path === "/rest/v1/rpc/is_app_organizer") return Response.json(false);
    const user = USER_OF[token];
    if (!user || !path.startsWith("/rest/v1/bookmarks")) return Response.json({ message: "nope" }, { status: 401 });
    const mine = tables.get(user) ?? new Set<string>();
    tables.set(user, mine);
    if (method === "GET") return Response.json([...mine].map((k) => ({ session_id: k })));
    if (method === "POST") {
      for (const row of JSON.parse(init?.body as string) as { session_id: string }[]) mine.add(row.session_id);
      return new Response(null, { status: 201 });
    }
    const list = decodeURIComponent(path.split("session_id=in.")[1] ?? "").replace(/^\(|\)$/g, "").split(",").map((k) => k.replace(/"/g, ""));
    for (const key of list) mine.delete(key);
    return new Response(null, { status: 204 });
  }) as unknown as typeof fetch;
  return { fn, tables, hooks, rowsOf: (user: string) => [...(tables.get(user) ?? [])].sort() };
}

describe("account merge pinned to its user (ARCH-SCHED-1)", () => {
  it("a sign-out mid-merge adds nothing to the new anonymous user, keeps the cleared phone clear and loses nothing on the next sign-in", async () => {
    // The audit's scripted interleaving: device [mine, fresh], baseline [gone, mine], account [gone, mine, theirs].
    const storage = deviceStorage({
      "schedule-bookmarks:sec": JSON.stringify(["mine", "fresh"]),
      [BOOKMARK_BASELINE_PREFIX + "acc-1"]: JSON.stringify(["sec/gone", "sec/mine"]),
      [attendeeSessionKey(backend)]: JSON.stringify({ accessToken: ACCOUNT, refreshToken: "cr", expiresAt: NOW / 1000 + 3600, userId: "acc-1" }),
    });
    const project_ = project({ "acc-1": ["sec/gone", "sec/mine", "sec/theirs"] });
    const deps = { fetch: project_.fn, now: () => NOW, storage, locks: null, storageEvents: null };
    const attendee = createAttendeeApi(backend, deps);
    const account = createAccountApi(backend, attendee, { ...deps, pushSubscription: async () => null });
    // The attendee signs out while the merge's remove request is in flight.
    const during: { task?: Promise<unknown> } = {};
    project_.hooks.beforeAnswer = (method, path) => {
      if (method === "DELETE" && path.startsWith("/rest/v1/bookmarks") && !during.task) during.task = account.signOut();
    };

    const pinned = attendee.pin();
    expect(pinned?.userId).toBe("acc-1");
    if (!pinned) return;
    // The pinned DELETE re-checks the identity once answered and stops the merge (ARCH-SCHED-1, round 5).
    await expect(mergeBookmarks(pinned, storage, "acc-1")).rejects.toBeInstanceOf(SessionChangedError);
    await during.task;

    // The cleared phone stays clear: no other device's bookmark written back, no baseline re-created.
    expect(storage.getItem("schedule-bookmarks:sec")).toBeNull();
    expect(storage.getItem(BOOKMARK_BASELINE_PREFIX + "acc-1")).toBeNull();
    // Nothing was added for the fresh anonymous attendee; the account only lost what this device removed.
    expect(project_.rowsOf("anon-1")).toEqual([]);
    expect(project_.rowsOf("acc-1")).toEqual(["sec/mine", "sec/theirs"]);

    // The account signs in on this phone again: a union (no baseline), nothing is removed from it.
    await account.verifyCode("dancer@fest.test", "123456");
    const again = attendee.pin();
    if (!again) throw new Error("no session");
    await mergeBookmarks(again, storage, "acc-1");
    expect(project_.rowsOf("acc-1")).toEqual(["sec/mine", "sec/theirs"]);
    expect(JSON.parse(storage.getItem("schedule-bookmarks:sec") ?? "[]")).toEqual(["mine", "theirs"]);
  });

  it("a sign-out during the additions stops before the local apply and the baseline", async () => {
    const storage = deviceStorage({
      "schedule-bookmarks:sec": JSON.stringify(["new"]),
      [attendeeSessionKey(backend)]: JSON.stringify({ accessToken: ACCOUNT, refreshToken: "cr", expiresAt: NOW / 1000 + 3600, userId: "acc-1" }),
    });
    const project_ = project({ "acc-1": ["sec/other"] });
    const deps = { fetch: project_.fn, now: () => NOW, storage, locks: null, storageEvents: null };
    const attendee = createAttendeeApi(backend, deps);
    const account = createAccountApi(backend, attendee, { ...deps, pushSubscription: async () => null });
    const during: { task?: Promise<unknown> } = {};
    project_.hooks.beforeAnswer = (method, path) => {
      if (method === "POST" && path.startsWith("/rest/v1/bookmarks") && !during.task) during.task = account.signOut();
    };
    const pinned = attendee.pin();
    if (!pinned) throw new Error("no session");
    await expect(mergeBookmarks(pinned, storage, "acc-1")).rejects.toBeInstanceOf(SessionChangedError);
    await during.task;
    expect(storage.getItem("schedule-bookmarks:sec")).toBeNull();
    expect(storage.getItem(BOOKMARK_BASELINE_PREFIX + "acc-1")).toBeNull();
  });
});

describe("anonymous mirror pinned to its user (ARCH-SCHED-3 / SEC-APP-5)", () => {
  it("an account signing in mid-mirror never has its other devices' bookmarks deleted", async () => {
    const storage = deviceStorage({
      [attendeeSessionKey(backend)]: JSON.stringify({ accessToken: ANON, refreshToken: "ar", expiresAt: NOW / 1000 + 3600, userId: "anon-1" }),
    });
    const project_ = project({ "anon-1": ["sec/a"], "acc-1": ["sec/phone-2", "sec/laptop"] });
    const deps = { fetch: project_.fn, now: () => NOW, storage, locks: null, storageEvents: null };
    const attendee = createAttendeeApi(backend, deps);
    const account = createAccountApi(backend, attendee, { ...deps, pushSubscription: async () => null });
    const during: { task?: Promise<unknown> } = {};
    project_.hooks.beforeAnswer = (method, path) => {
      if (method !== "GET" || !path.startsWith("/rest/v1/bookmarks") || during.task) return;
      // The sign-in (verify, then the organizer check, SEC-APP-1) completes before this GET answers.
      during.task = account.verifyCode("dancer@fest.test", "123456");
      return during.task;
    };
    const pinned = attendee.pin();
    if (!pinned) throw new Error("no session");
    expect(pinned.anonymous).toBe(true);
    // The device has no bookmarks: the mirror would delete every remote row.
    await expect(reconcileBookmarks(pinned, [])).rejects.toBeInstanceOf(SessionChangedError);
    await during.task;
    expect(attendee.session?.userId).toBe("acc-1");
    expect(project_.rowsOf("acc-1")).toEqual(["sec/laptop", "sec/phone-2"]);
    expect(project_.rowsOf("anon-1")).toEqual(["sec/a"]);
  });
});
