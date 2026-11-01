import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useBookmarkSync } from "../use-bookmark-sync";
import { useScheduleBookmarks } from "../use-schedule-bookmarks";

function fakeApi(remote: string[] = []) {
  const rows = new Set(remote);
  return {
    rows,
    listBookmarks: vi.fn(async () => [...rows]),
    addBookmarks: vi.fn(async (keys: readonly string[]) => { for (const k of keys) rows.add(k); }),
    removeBookmarks: vi.fn(async (keys: readonly string[]) => { for (const k of keys) rows.delete(k); }),
    clearBookmarks: vi.fn(async () => { rows.clear(); }),
  };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

beforeEach(() => {
  localStorage.clear();
});
afterEach(() => {
  localStorage.clear();
});

describe("useBookmarkSync", () => {
  it("sends nothing while reminders cannot reach the attendee (inactive)", async () => {
    localStorage.setItem("schedule-bookmarks:sec", JSON.stringify(["s1"]));
    const api = fakeApi();
    renderHook(() => { useBookmarkSync({ api, active: false, debounceMs: 5 }); });
    window.dispatchEvent(new Event("sdc:schedule-bookmarks-changed"));
    await sleep(30);
    expect(api.listBookmarks).not.toHaveBeenCalled();
    expect(api.addBookmarks).not.toHaveBeenCalled();
    expect(api.clearBookmarks).not.toHaveBeenCalled();
  });

  it("bulk-syncs every local bookmark when it becomes active (app start / just enabled)", async () => {
    localStorage.setItem("schedule-bookmarks:sec-a", JSON.stringify(["s1", "s2"]));
    localStorage.setItem("schedule-bookmarks:sec-b", JSON.stringify(["s1"]));
    const api = fakeApi(["sec-a/old"]);
    renderHook(() => { useBookmarkSync({ api, active: true, debounceMs: 5 }); });
    await waitFor(() => { expect([...api.rows].sort()).toEqual(["sec-a/s1", "sec-a/s2", "sec-b/s1"]); });
    expect(api.removeBookmarks).toHaveBeenCalledWith(["sec-a/old"]);
  });

  it("mirrors a toggle (add, then removal) after a short debounce", async () => {
    const api = fakeApi();
    const { result } = renderHook(() => {
      useBookmarkSync({ api, active: true, debounceMs: 5 });
      return useScheduleBookmarks("sec");
    });
    await waitFor(() => { expect(api.listBookmarks).toHaveBeenCalledTimes(1); });
    act(() => { result.current.toggle("s1"); });
    await waitFor(() => { expect([...api.rows]).toEqual(["sec/s1"]); });
    act(() => { result.current.toggle("s1"); });
    await waitFor(() => { expect(api.rows.size).toBe(0); });
    expect(api.removeBookmarks).toHaveBeenLastCalledWith(["sec/s1"]);
  });

  it("coalesces a burst of toggles into one sync", async () => {
    const api = fakeApi();
    const { result } = renderHook(() => {
      useBookmarkSync({ api, active: true, debounceMs: 20 });
      return useScheduleBookmarks("sec");
    });
    await waitFor(() => { expect(api.listBookmarks).toHaveBeenCalledTimes(1); });
    act(() => {
      result.current.toggle("s1");
      result.current.toggle("s2");
      result.current.toggle("s3");
    });
    await waitFor(() => { expect(api.rows.size).toBe(3); });
    expect(api.listBookmarks).toHaveBeenCalledTimes(2);
    expect(api.addBookmarks).toHaveBeenCalledTimes(1);
  });

  it("does not loop on failure: the next change (or reconnect) retries", async () => {
    localStorage.setItem("schedule-bookmarks:sec", JSON.stringify(["s1"]));
    const api = fakeApi();
    api.listBookmarks.mockRejectedValueOnce(new Error("offline"));
    renderHook(() => { useBookmarkSync({ api, active: true, debounceMs: 5 }); });
    await waitFor(() => { expect(api.listBookmarks).toHaveBeenCalledTimes(1); });
    await sleep(30);
    expect(api.listBookmarks).toHaveBeenCalledTimes(1);
    expect(api.rows.size).toBe(0);
    window.dispatchEvent(new Event("online"));
    await waitFor(() => { expect([...api.rows]).toEqual(["sec/s1"]); });
  });

  it("follows bookmark changes made in another tab", async () => {
    const api = fakeApi();
    renderHook(() => { useBookmarkSync({ api, active: true, debounceMs: 5 }); });
    await waitFor(() => { expect(api.listBookmarks).toHaveBeenCalledTimes(1); });
    localStorage.setItem("schedule-bookmarks:sec", JSON.stringify(["s9"]));
    window.dispatchEvent(new StorageEvent("storage", { key: "unrelated" }));
    await sleep(20);
    expect(api.listBookmarks).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new StorageEvent("storage", { key: "schedule-bookmarks:sec" }));
    await waitFor(() => { expect([...api.rows]).toEqual(["sec/s9"]); });
  });

  it("removes the synced copy when notifications are switched off, and stops listening", async () => {
    localStorage.setItem("schedule-bookmarks:sec", JSON.stringify(["s1"]));
    const api = fakeApi();
    const { rerender } = renderHook(({ active }) => { useBookmarkSync({ api, active, debounceMs: 5 }); }, { initialProps: { active: true } });
    await waitFor(() => { expect(api.rows.size).toBe(1); });
    rerender({ active: false });
    await waitFor(() => { expect(api.clearBookmarks).toHaveBeenCalledTimes(1); });
    expect(api.rows.size).toBe(0);
    window.dispatchEvent(new Event("sdc:schedule-bookmarks-changed"));
    await sleep(20);
    expect(api.listBookmarks).toHaveBeenCalledTimes(1);
  });

  it("never blocks the bookmarks themselves: toggling works with the project unreachable", async () => {
    const api = fakeApi();
    api.listBookmarks.mockRejectedValue(new Error("offline"));
    const { result } = renderHook(() => {
      useBookmarkSync({ api, active: true, debounceMs: 5 });
      return useScheduleBookmarks("sec");
    });
    act(() => { result.current.toggle("s1"); });
    expect(result.current.bookmarked.has("s1")).toBe(true);
    expect(JSON.parse(localStorage.getItem("schedule-bookmarks:sec") ?? "[]")).toEqual(["s1"]);
    await sleep(20);
  });
});
