import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useBookmarkSync } from "../use-bookmark-sync";
import { useScheduleBookmarks } from "../use-schedule-bookmarks";

interface Identity { userId: string; anonymous: boolean }

/**
 * The attendee client as the sync sees it: one project's rows, and calls pinned to the identity of the
 * moment (`pin()`), which throw once `identity` changes, like AttendeeApi.pin().
 */
function fakeApi(remote: string[] = [], start: Identity | null = { userId: "anon-1", anonymous: true }) {
  const rows = new Set(remote);
  const calls = {
    listBookmarks: vi.fn(async () => [...rows]),
    addBookmarks: vi.fn(async (keys: readonly string[]) => { for (const k of keys) rows.add(k); }),
    removeBookmarks: vi.fn(async (keys: readonly string[]) => { for (const k of keys) rows.delete(k); }),
    clearBookmarks: vi.fn(async () => { rows.clear(); }),
  };
  const api = {
    rows,
    ...calls,
    identity: start,
    ensureSession: vi.fn(async () => {
      api.identity ??= { userId: "anon-new", anonymous: true };
      return api.identity;
    }),
    pin() {
      const pinned = api.identity;
      if (!pinned) return null;
      const guard = <A extends unknown[], R>(fn: (...args: A) => Promise<R>) => async (...args: A): Promise<R> => {
        if (api.identity !== pinned) throw new Error("the attendee changed");
        return fn(...args);
      };
      return {
        userId: pinned.userId,
        anonymous: pinned.anonymous,
        get session() {
          return api.identity === pinned ? { userId: pinned.userId } : null;
        },
        listBookmarks: guard(calls.listBookmarks),
        addBookmarks: guard(calls.addBookmarks),
        removeBookmarks: guard(calls.removeBookmarks),
        clearBookmarks: guard(calls.clearBookmarks),
      };
    },
  };
  return api;
}

/**
 * Fake timers drive every wait: the 5 ms debounce elapses in fake time, so a "nothing was sent"
 * assertion really covers the debounce window instead of racing a real `sleep`.
 */
async function flush(ms = 50): Promise<void> {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms); });
}

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
});

describe("useBookmarkSync", () => {
  it("sends nothing while reminders cannot reach the attendee (inactive)", async () => {
    localStorage.setItem("schedule-bookmarks:sec", JSON.stringify(["s1"]));
    const api = fakeApi();
    renderHook(() => { useBookmarkSync({ api, active: false, debounceMs: 5 }); });
    window.dispatchEvent(new Event("sdc:schedule-bookmarks-changed"));
    await flush(30);
    expect(api.listBookmarks).not.toHaveBeenCalled();
    expect(api.addBookmarks).not.toHaveBeenCalled();
    expect(api.clearBookmarks).not.toHaveBeenCalled();
  });

  it("bulk-syncs every local bookmark when it becomes active (app start / just enabled)", async () => {
    localStorage.setItem("schedule-bookmarks:sec-a", JSON.stringify(["s1", "s2"]));
    localStorage.setItem("schedule-bookmarks:sec-b", JSON.stringify(["s1"]));
    const api = fakeApi(["sec-a/old"]);
    renderHook(() => { useBookmarkSync({ api, active: true, debounceMs: 5 }); });
    await flush();
    expect([...api.rows].sort()).toEqual(["sec-a/s1", "sec-a/s2", "sec-b/s1"]);
    expect(api.removeBookmarks).toHaveBeenCalledWith(["sec-a/old"]);
  });

  it("mirrors a toggle (add, then removal) after a short debounce", async () => {
    const api = fakeApi();
    const { result } = renderHook(() => {
      useBookmarkSync({ api, active: true, debounceMs: 5 });
      return useScheduleBookmarks("sec");
    });
    await flush();
    expect(api.listBookmarks).toHaveBeenCalledTimes(1);
    act(() => { result.current.toggle("s1"); });
    await flush();
    expect([...api.rows]).toEqual(["sec/s1"]);
    act(() => { result.current.toggle("s1"); });
    await flush();
    expect(api.rows.size).toBe(0);
    expect(api.removeBookmarks).toHaveBeenLastCalledWith(["sec/s1"]);
  });

  it("coalesces a burst of toggles into one sync", async () => {
    const api = fakeApi();
    const { result } = renderHook(() => {
      useBookmarkSync({ api, active: true, debounceMs: 20 });
      return useScheduleBookmarks("sec");
    });
    await flush();
    expect(api.listBookmarks).toHaveBeenCalledTimes(1);
    act(() => {
      result.current.toggle("s1");
      result.current.toggle("s2");
      result.current.toggle("s3");
    });
    await flush();
    expect(api.rows.size).toBe(3);
    expect(api.listBookmarks).toHaveBeenCalledTimes(2);
    expect(api.addBookmarks).toHaveBeenCalledTimes(1);
  });

  it("does not loop on failure: the next change (or reconnect) retries", async () => {
    localStorage.setItem("schedule-bookmarks:sec", JSON.stringify(["s1"]));
    const api = fakeApi();
    api.listBookmarks.mockRejectedValueOnce(new Error("offline"));
    renderHook(() => { useBookmarkSync({ api, active: true, debounceMs: 5 }); });
    await flush();
    expect(api.listBookmarks).toHaveBeenCalledTimes(1);
    await flush(30);
    expect(api.listBookmarks).toHaveBeenCalledTimes(1);
    expect(api.rows.size).toBe(0);
    window.dispatchEvent(new Event("online"));
    await flush();
    expect([...api.rows]).toEqual(["sec/s1"]);
  });

  it("follows bookmark changes made in another tab", async () => {
    const api = fakeApi();
    renderHook(() => { useBookmarkSync({ api, active: true, debounceMs: 5 }); });
    await flush();
    expect(api.listBookmarks).toHaveBeenCalledTimes(1);
    localStorage.setItem("schedule-bookmarks:sec", JSON.stringify(["s9"]));
    window.dispatchEvent(new StorageEvent("storage", { key: "unrelated" }));
    await flush(20);
    expect(api.listBookmarks).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new StorageEvent("storage", { key: "schedule-bookmarks:sec" }));
    await flush();
    expect([...api.rows]).toEqual(["sec/s9"]);
  });

  it("removes the synced copy when notifications are switched off, and stops listening", async () => {
    localStorage.setItem("schedule-bookmarks:sec", JSON.stringify(["s1"]));
    const api = fakeApi();
    const { rerender } = renderHook(({ active }) => { useBookmarkSync({ api, active, debounceMs: 5 }); }, { initialProps: { active: true } });
    await flush();
    expect(api.rows.size).toBe(1);
    rerender({ active: false });
    await flush();
    expect(api.clearBookmarks).toHaveBeenCalledTimes(1);
    expect(api.rows.size).toBe(0);
    window.dispatchEvent(new Event("sdc:schedule-bookmarks-changed"));
    await flush(20);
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
    await flush(20);
  });

  describe("pinned to the identity it started with (ARCH-SCHED-3 / SEC-APP-5)", () => {
    it("never mirrors into an account (the account prop trails a sign-in by a render)", async () => {
      const api = fakeApi(["sec/other-device"], { userId: "acc-1", anonymous: false });
      renderHook(() => { useBookmarkSync({ api, active: true, account: null, debounceMs: 5 }); });
      await flush();
      expect(api.listBookmarks).not.toHaveBeenCalled();
      expect(api.removeBookmarks).not.toHaveBeenCalled();
      expect([...api.rows]).toEqual(["sec/other-device"]);
    });

    it("a sign-in mid-mirror stops it before it deletes anything", async () => {
      const api = fakeApi(["sec/other-device"]);
      api.listBookmarks.mockImplementationOnce(async () => {
        api.identity = { userId: "acc-1", anonymous: false };
        return ["sec/other-device"];
      });
      renderHook(() => { useBookmarkSync({ api, active: true, account: null, debounceMs: 5 }); });
      await flush();
      expect(api.listBookmarks).toHaveBeenCalledTimes(1);
      expect(api.removeBookmarks).not.toHaveBeenCalled();
      expect([...api.rows]).toEqual(["sec/other-device"]);
    });

    it("signs in anonymously first when there is no session yet, and only clears an anonymous copy", async () => {
      localStorage.setItem("schedule-bookmarks:sec", JSON.stringify(["s1"]));
      const api = fakeApi([], null);
      const { rerender } = renderHook(({ active }) => { useBookmarkSync({ api, active, debounceMs: 5 }); }, { initialProps: { active: true } });
      await flush();
      expect(api.ensureSession).toHaveBeenCalled();
      expect([...api.rows]).toEqual(["sec/s1"]);
      // An account signed in meanwhile: switching off never clears the account's copy.
      api.identity = { userId: "acc-1", anonymous: false };
      rerender({ active: false });
      await flush();
      expect(api.clearBookmarks).not.toHaveBeenCalled();
    });
  });

  describe("attendee account (Accounts plugin)", () => {
    function accountApi(remote: string[] = [], userId = "acc-1") {
      return fakeApi(remote, { userId, anonymous: false });
    }

    it("merges instead of mirroring: another device's bookmark reaches this one and the schedule re-reads it", async () => {
      localStorage.setItem("schedule-bookmarks:sec", JSON.stringify(["mine"]));
      const api = accountApi(["sec/theirs"]);
      const { result } = renderHook(() => {
        useBookmarkSync({ api, active: true, account: "acc-1", debounceMs: 5 });
        return useScheduleBookmarks("sec");
      });
      await flush();
      expect([...api.rows].sort()).toEqual(["sec/mine", "sec/theirs"]);
      expect(api.removeBookmarks).not.toHaveBeenCalled();
      expect([...result.current.bookmarked].sort()).toEqual(["mine", "theirs"]);
    });

    it("picks up other devices' changes when the app returns to the foreground", async () => {
      const api = accountApi([]);
      renderHook(() => { useBookmarkSync({ api, active: true, account: "acc-1", debounceMs: 5 }); });
      await flush();
      expect(api.listBookmarks).toHaveBeenCalledTimes(1);
      api.rows.add("sec/later");
      document.dispatchEvent(new Event("visibilitychange"));
      await flush();
      expect(api.listBookmarks).toHaveBeenCalledTimes(2);
      expect(JSON.parse(localStorage.getItem("schedule-bookmarks:sec") ?? "[]")).toEqual(["later"]);
    });

    it("never removes an account's synced copy when it stops being active (its other devices still use it)", async () => {
      const api = accountApi(["sec/s1"]);
      const { rerender } = renderHook(({ active }) => { useBookmarkSync({ api, active, account: "acc-1", debounceMs: 5 }); }, { initialProps: { active: true } });
      await flush();
      rerender({ active: false });
      await flush();
      expect(api.clearBookmarks).not.toHaveBeenCalled();
    });
  });
});

