import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { scheduleBookmarksKey, useScheduleBookmarks } from "../use-schedule-bookmarks";

/**
 * Two tabs of the app share localStorage (ARCH-SCHED-2). jsdom fires no `storage` event for the
 * writing window, so the tests dispatch the one another tab would cause, or leave it out to prove
 * the read-modify-write toggle.
 */
const KEY = scheduleBookmarksKey("sec");
const stored = () => JSON.parse(localStorage.getItem(KEY) ?? "[]") as string[];

beforeEach(() => {
  localStorage.clear();
});
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("useScheduleBookmarks across tabs (ARCH-SCHED-2)", () => {
  it("a toggle in a tab holding a stale set keeps what another tab saved meanwhile", () => {
    const tabA = renderHook(() => useScheduleBookmarks("sec"));
    const tabB = renderHook(() => useScheduleBookmarks("sec"));
    act(() => { tabB.result.current.toggle("theirs"); });
    // Tab A never heard of it (no event yet) and toggles another session.
    act(() => { tabA.result.current.toggle("mine"); });
    expect(stored().sort()).toEqual(["mine", "theirs"]);
    expect([...tabA.result.current.bookmarked].sort()).toEqual(["mine", "theirs"]);
    // Untoggling in A removes only that one id.
    act(() => { tabA.result.current.toggle("mine"); });
    expect(stored()).toEqual(["theirs"]);
  });

  it("re-reads when another tab changes this section or clears storage, and ignores other keys", () => {
    const { result } = renderHook(() => useScheduleBookmarks("sec"));
    localStorage.setItem(KEY, JSON.stringify(["s1"]));
    act(() => { window.dispatchEvent(new StorageEvent("storage", { key: "schedule-bookmarks:other" })); });
    expect(result.current.bookmarked.size).toBe(0);
    act(() => { window.dispatchEvent(new StorageEvent("storage", { key: KEY })); });
    expect([...result.current.bookmarked]).toEqual(["s1"]);
    // A sign-out in the other tab cleared the device.
    localStorage.removeItem(KEY);
    act(() => { window.dispatchEvent(new StorageEvent("storage", { key: null })); });
    expect(result.current.bookmarked.size).toBe(0);
  });

  it("keeps working in memory when storage cannot be used", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("denied"); });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("denied"); });
    const { result } = renderHook(() => useScheduleBookmarks("sec"));
    act(() => { result.current.toggle("s1"); });
    act(() => { result.current.toggle("s2"); });
    expect([...result.current.bookmarked].sort()).toEqual(["s1", "s2"]);
    act(() => { result.current.toggle("s1"); });
    expect([...result.current.bookmarked]).toEqual(["s2"]);
  });
});
