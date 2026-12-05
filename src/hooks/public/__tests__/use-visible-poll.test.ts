import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useVisiblePoll } from "@/hooks/public/use-visible-poll";

afterEach(() => {
  vi.useRealTimers();
});

describe("useVisiblePoll", () => {
  it("keeps polling (timer and visibility listener) after a read that throws synchronously", async () => {
    vi.useFakeTimers();
    const addListener = vi.spyOn(document, "addEventListener");
    let calls = 0;
    const read = vi.fn(() => {
      calls += 1;
      if (calls === 1) throw new Error("not ready");
      return Promise.resolve(calls);
    });
    const { result, unmount } = renderHook(() => useVisiblePoll(read, 1000, 0));
    expect(read).toHaveBeenCalledTimes(1);
    expect(result.current).toBe(0);
    expect(addListener).toHaveBeenCalledWith("visibilitychange", expect.any(Function));

    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(read).toHaveBeenCalledTimes(2);
    expect(result.current).toBe(2);

    await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
    expect(read).toHaveBeenCalledTimes(3);
    expect(result.current).toBe(3);
    unmount();
    addListener.mockRestore();
  });

  it("stores function values as values instead of calling them as state updaters", async () => {
    const first = () => "initial";
    const next = () => "polled";
    const read = vi.fn(() => Promise.resolve(next));
    const { result } = renderHook(() => useVisiblePoll<() => string>(read, 60_000, first));
    expect(result.current).toBe(first);
    await act(async () => { await Promise.resolve(); });
    expect(result.current).toBe(next);
  });

  it("does nothing without a read", () => {
    const { result } = renderHook(() => useVisiblePoll<number>(null, 1000, 7));
    expect(result.current).toBe(7);
  });
});
