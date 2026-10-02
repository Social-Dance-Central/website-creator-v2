import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";
import {
  useDiscardEscapeHatch,
  DISCARD_ESCAPE_HATCH_DELAY_MS,
} from "../useDiscardEscapeHatch";
import type { SaveHealth } from "@/store/editor-store.shared";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useDiscardEscapeHatch", () => {
  it("stays hidden while healthy", () => {
    const { result } = renderHook(({ h }) => useDiscardEscapeHatch(h), {
      initialProps: { h: "ok" as SaveHealth | undefined },
    });
    expect(result.current).toBe(false);
    act(() => { vi.advanceTimersByTime(DISCARD_ESCAPE_HATCH_DELAY_MS * 2); });
    expect(result.current).toBe(false);
  });

  it("stays hidden before the grace window elapses, then shows after", () => {
    const { result } = renderHook(({ h }) => useDiscardEscapeHatch(h), {
      initialProps: { h: "error" as SaveHealth | undefined },
    });
    expect(result.current).toBe(false);
    act(() => { vi.advanceTimersByTime(DISCARD_ESCAPE_HATCH_DELAY_MS - 1); });
    expect(result.current).toBe(false);
    act(() => { vi.advanceTimersByTime(1); });
    expect(result.current).toBe(true);
  });

  it("resets and restarts the grace window when health recovers then fails again", () => {
    const { result, rerender } = renderHook(({ h }) => useDiscardEscapeHatch(h), {
      initialProps: { h: "error" as SaveHealth | undefined },
    });

    // Part-way through the window, health recovers — timer cancels.
    act(() => { vi.advanceTimersByTime(DISCARD_ESCAPE_HATCH_DELAY_MS - 5_000); });
    rerender({ h: "ok" });
    act(() => { vi.advanceTimersByTime(DISCARD_ESCAPE_HATCH_DELAY_MS); });
    expect(result.current).toBe(false);

    // Failing again must restart the full window from zero, not fire early.
    rerender({ h: "error" });
    act(() => { vi.advanceTimersByTime(DISCARD_ESCAPE_HATCH_DELAY_MS - 1); });
    expect(result.current).toBe(false);
    act(() => { vi.advanceTimersByTime(1); });
    expect(result.current).toBe(true);
  });

  it("hides again once health recovers after the banner has shown", () => {
    const { result, rerender } = renderHook(({ h }) => useDiscardEscapeHatch(h), {
      initialProps: { h: "error" as SaveHealth | undefined },
    });
    act(() => { vi.advanceTimersByTime(DISCARD_ESCAPE_HATCH_DELAY_MS); });
    expect(result.current).toBe(true);
    rerender({ h: "ok" });
    expect(result.current).toBe(false);
  });
});
