import { describe, expect, it, vi } from "vitest";
import { collectLocalBookmarkKeys, reconcileBookmarks, type BookmarkSyncApi } from "../bookmark-sync";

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
