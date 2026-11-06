import { describe, expect, it, vi } from "vitest";
import {
  BOOKMARKS_REPLACED_EVENT,
  applyLocalBookmarkChanges,
  clearDeviceBookmarks,
  collectLocalBookmarkKeys,
  loadBookmarkBaseline,
  mergeBookmarks,
  planBookmarkMerge,
  reconcileBookmarks,
  type BookmarkSyncApi,
} from "../bookmark-sync";

function storageOf(entries: Record<string, string>): Pick<Storage, "length" | "key" | "getItem"> {
  const keys = Object.keys(entries);
  return { length: keys.length, key: (i) => keys[i] ?? null, getItem: (k) => entries[k] ?? null };
}

function fakeApi(remote: string[]) {
  const rows = new Set(remote);
  const api = {
    listBookmarks: vi.fn(async () => [...rows]),
    addBookmarks: vi.fn(async (keys: readonly string[]) => { for (const k of keys) rows.add(k); }),
    removeBookmarks: vi.fn(async (keys: readonly string[]) => { for (const k of keys) rows.delete(k); }),
  } satisfies BookmarkSyncApi;
  return { api, rows };
}

describe("collectLocalBookmarkKeys", () => {
  it("reads every schedule section's bookmarks as <section>/<session> keys", () => {
    const storage = storageOf({
      "schedule-bookmarks:sec-a": JSON.stringify(["s1", "s2"]),
      "schedule-bookmarks:sec-b": JSON.stringify(["s1"]),
      "other-key": JSON.stringify(["x"]),
      "schedule-bookmarks:broken": "{not json",
      "schedule-bookmarks:object": JSON.stringify({ s1: true }),
      "schedule-bookmarks:sec-c": JSON.stringify(["bad id", 7, "ok"]),
    });
    expect(collectLocalBookmarkKeys(storage)).toEqual(["sec-a/s1", "sec-a/s2", "sec-b/s1", "sec-c/ok"]);
  });

  it("is bounded by the per-attendee cap and safe without storage", () => {
    const many = Array.from({ length: 1500 }, (_, i) => `s${String(i).padStart(4, "0")}`);
    expect(collectLocalBookmarkKeys(storageOf({ "schedule-bookmarks:sec": JSON.stringify(many) }))).toHaveLength(1000);
    expect(collectLocalBookmarkKeys(storageOf({ "schedule-bookmarks:sec": JSON.stringify(many) }), Infinity)).toHaveLength(1500);
    expect(collectLocalBookmarkKeys(null)).toEqual([]);
    const throwing = { get length(): number { throw new Error("denied"); }, key: () => null, getItem: () => null };
    expect(collectLocalBookmarkKeys(throwing)).toEqual([]);
  });
});

describe("reconcileBookmarks", () => {
  it("bulk-adds everything on first sync", async () => {
    const { api, rows } = fakeApi([]);
    await expect(reconcileBookmarks(api, ["sec/s1", "sec/s2"])).resolves.toEqual({ added: 2, removed: 0 });
    expect([...rows].sort()).toEqual(["sec/s1", "sec/s2"]);
    expect(api.removeBookmarks).not.toHaveBeenCalled();
  });

  it("removes what the device no longer has before adding, and is a no-op when in step", async () => {
    const { api, rows } = fakeApi(["sec/s1", "sec/gone"]);
    await expect(reconcileBookmarks(api, ["sec/s1", "sec/new"])).resolves.toEqual({ added: 1, removed: 1 });
    expect(api.removeBookmarks.mock.invocationCallOrder[0]).toBeLessThan(api.addBookmarks.mock.invocationCallOrder[0] ?? 0);
    expect([...rows].sort()).toEqual(["sec/new", "sec/s1"]);
    api.addBookmarks.mockClear();
    api.removeBookmarks.mockClear();
    await expect(reconcileBookmarks(api, ["sec/s1", "sec/new"])).resolves.toEqual({ added: 0, removed: 0 });
    expect(api.addBookmarks).not.toHaveBeenCalled();
    expect(api.removeBookmarks).not.toHaveBeenCalled();
  });

  it("never sends malformed keys and leaves rows it cannot address", async () => {
    const { api } = fakeApi(["legacy id"]);
    await reconcileBookmarks(api, ["sec/s1", "bad key"]);
    expect(api.addBookmarks).toHaveBeenCalledWith(["sec/s1"]);
    expect(api.removeBookmarks).not.toHaveBeenCalled();
  });

  it("propagates a failure so the caller can retry", async () => {
    const { api } = fakeApi([]);
    api.listBookmarks.mockRejectedValueOnce(new Error("offline"));
    await expect(reconcileBookmarks(api, ["sec/s1"])).rejects.toThrow("offline");
  });
});

/** A full Storage over a Map (what an account sync reads and writes). */
function fullStorage(entries: Record<string, string> = {}): Storage & { map: Map<string, string> } {
  const map = new Map(Object.entries(entries));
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

describe("planBookmarkMerge (attendee accounts)", () => {
  it("is a union the first time a device syncs with the account: nothing is lost", () => {
    expect(planBookmarkMerge(["sec/a", "sec/b"], ["sec/b", "sec/c"], null)).toEqual({ add: ["sec/a"], remove: [], result: ["sec/a", "sec/b", "sec/c"], unsynced: [] });
  });

  it("sends this device's additions and removals, and takes the other devices' changes", () => {
    // Last sync: a, b. Since then this device added d and removed b; another device added c and removed a.
    const plan = planBookmarkMerge(["sec/a", "sec/d"], ["sec/b", "sec/c"], ["sec/a", "sec/b"]);
    expect(plan).toEqual({ add: ["sec/d"], remove: ["sec/b"], result: ["sec/c", "sec/d"], unsynced: [] });
  });

  it("ignores malformed keys and stays under the per-attendee cap", () => {
    const remote = Array.from({ length: 999 }, (_, i) => `sec/r${String(i)}`);
    const plan = planBookmarkMerge(["sec/x", "sec/y", "bad key"], remote, null);
    expect(plan.add).toEqual(["sec/x"]);
    expect(plan.result).toHaveLength(1000);
    expect(plan.unsynced).toEqual(["sec/y"]);
  });
});

describe("mergeBookmarks", () => {
  function accountApi(remote: string[], userId = "acc-1") {
    const rows = new Set(remote);
    return {
      rows,
      session: { userId } as { userId: string } | null,
      listBookmarks: vi.fn(async () => [...rows]),
      addBookmarks: vi.fn(async (keys: readonly string[]) => { for (const k of keys) rows.add(k); }),
      removeBookmarks: vi.fn(async (keys: readonly string[]) => { for (const k of keys) rows.delete(k); }),
    };
  }

  it("merges both ways, writes the other devices' bookmarks into this device and remembers the baseline", async () => {
    const storage = fullStorage({ "schedule-bookmarks:sec": JSON.stringify(["mine", "bad id"]) });
    const api = accountApi(["sec/theirs", "other/s1"]);
    const replaced = vi.fn();
    window.addEventListener(BOOKMARKS_REPLACED_EVENT, replaced);
    const result = await mergeBookmarks(api, storage, "acc-1");
    window.removeEventListener(BOOKMARKS_REPLACED_EVENT, replaced);
    expect(result).toEqual({ added: 1, removed: 0, changedLocal: true });
    expect([...api.rows].sort()).toEqual(["other/s1", "sec/mine", "sec/theirs"]);
    // The id that cannot be synced stays on the device untouched.
    expect(JSON.parse(storage.getItem("schedule-bookmarks:sec")!)).toEqual(["mine", "bad id", "theirs"]);
    expect(JSON.parse(storage.getItem("schedule-bookmarks:other")!)).toEqual(["s1"]);
    expect(loadBookmarkBaseline(storage, "acc-1")).toEqual(["other/s1", "sec/mine", "sec/theirs"]);
    expect(replaced).toHaveBeenCalledTimes(1);
  });

  it("a removal on another device removes the bookmark here; a removal here removes it there", async () => {
    const storage = fullStorage({
      "schedule-bookmarks:sec": JSON.stringify(["a", "b"]),
      "sdc-bookmarks-synced:acc-1": JSON.stringify(["sec/a", "sec/b", "sec/c"]),
    });
    // Another device removed a; this device removed c (local has a, b).
    const api = accountApi(["sec/b", "sec/c"]);
    await mergeBookmarks(api, storage, "acc-1");
    expect([...api.rows]).toEqual(["sec/b"]);
    expect(JSON.parse(storage.getItem("schedule-bookmarks:sec")!)).toEqual(["b"]);
    expect(api.removeBookmarks).toHaveBeenCalledWith(["sec/c"]);
    expect(api.addBookmarks).not.toHaveBeenCalled();
  });

  it("at the 1000-row cap, additions that don't fit stay on the device (only not synced) and sync once there is room (ARCH-SCHED-4)", async () => {
    // The account already holds 999 bookmarks (other devices); this phone signs in with 3 of its own.
    const theirs = Array.from({ length: 999 }, (_, i) => `other/r${String(i).padStart(3, "0")}`);
    const storage = fullStorage({ "schedule-bookmarks:sec": JSON.stringify(["x", "y", "z"]) });
    const api = accountApi(theirs);
    await expect(mergeBookmarks(api, storage, "acc-1")).resolves.toMatchObject({ added: 1, removed: 0, changedLocal: true });
    expect(api.rows.size).toBe(1000);
    expect(api.rows.has("sec/x")).toBe(true);
    // y and z did not fit: not synced, but the DEVICE keeps them (they used to vanish from it here).
    expect(JSON.parse(storage.getItem("schedule-bookmarks:sec")!)).toEqual(["x", "y", "z"]);
    expect(JSON.parse(storage.getItem("schedule-bookmarks:other")!)).toHaveLength(999);
    // The next sync (nothing changed) keeps them too.
    await mergeBookmarks(api, storage, "acc-1");
    expect(JSON.parse(storage.getItem("schedule-bookmarks:sec")!)).toEqual(["x", "y", "z"]);
    // Another device frees room: a later sync sends what was left out, and the device still has it all.
    api.rows.delete("other/r000");
    api.rows.delete("other/r001");
    await mergeBookmarks(api, storage, "acc-1");
    await mergeBookmarks(api, storage, "acc-1");
    expect(api.rows.has("sec/y") && api.rows.has("sec/z")).toBe(true);
    expect(JSON.parse(storage.getItem("schedule-bookmarks:sec")!)).toEqual(["x", "y", "z"]);
  });

  it("above the cap, a key past the sorted cut is never removed from the account's other devices (ARCH-SCHED-6)", async () => {
    // 1000 keys sort before "sec/zz": a capped read of this device would not see it.
    const many = Array.from({ length: 1000 }, (_, i) => `a${String(i).padStart(4, "0")}`);
    const storage = fullStorage({
      "schedule-bookmarks:sec": JSON.stringify([...many, "zz"]),
      "sdc-bookmarks-synced:acc-1": JSON.stringify(["sec/zz"]),
    });
    const api = accountApi(["sec/zz"]);
    await mergeBookmarks(api, storage, "acc-1");
    expect(api.removeBookmarks).not.toHaveBeenCalled();
    expect(api.rows.has("sec/zz")).toBe(true);
    // The device keeps everything; only the 999 that fit are added (the rest stays unsynced, on the device).
    expect(JSON.parse(storage.getItem("schedule-bookmarks:sec")!)).toHaveLength(1001);
    expect(api.rows.size).toBe(1000);
    expect(loadBookmarkBaseline(storage, "acc-1")).toContain("sec/zz");
  });

  it("does nothing once the session belongs to someone else (signed out meanwhile)", async () => {
    const storage = fullStorage({ "schedule-bookmarks:sec": JSON.stringify(["a"]) });
    const api = accountApi(["sec/z"], "anon-9");
    await expect(mergeBookmarks(api, storage, "acc-1")).resolves.toBeNull();
    expect(api.addBookmarks).not.toHaveBeenCalled();
    expect(storage.getItem("schedule-bookmarks:sec")).toBe(JSON.stringify(["a"]));
  });

  it("propagates a failure so the caller can retry, leaving the baseline as it was", async () => {
    const storage = fullStorage({ "schedule-bookmarks:sec": JSON.stringify(["a"]) });
    const api = accountApi([]);
    api.addBookmarks.mockRejectedValueOnce(new Error("offline"));
    await expect(mergeBookmarks(api, storage, "acc-1")).rejects.toThrow("offline");
    expect(loadBookmarkBaseline(storage, "acc-1")).toBeNull();
  });
});

describe("device bookmark storage", () => {
  it("applies changes per section and reports nothing changed when in step", () => {
    const storage = fullStorage({ "schedule-bookmarks:sec": JSON.stringify(["a"]) });
    expect(applyLocalBookmarkChanges(storage, ["sec/a"], [])).toBe(false);
    expect(applyLocalBookmarkChanges(storage, ["sec/b", "new/x"], ["sec/a"])).toBe(true);
    expect(JSON.parse(storage.getItem("schedule-bookmarks:sec")!)).toEqual(["b"]);
    expect(JSON.parse(storage.getItem("schedule-bookmarks:new")!)).toEqual(["x"]);
    expect(applyLocalBookmarkChanges(null, ["sec/b"], [])).toBe(false);
  });

  it("clears every bookmark and account baseline of the device, nothing else", () => {
    const storage = fullStorage({
      "schedule-bookmarks:a": "[]",
      "schedule-bookmarks:b": JSON.stringify(["x"]),
      "sdc-bookmarks-synced:acc-1": "[]",
      "sdc-attendee-session:host": "{}",
    });
    clearDeviceBookmarks(storage);
    expect([...storage.map.keys()]).toEqual(["sdc-attendee-session:host"]);
  });
});
