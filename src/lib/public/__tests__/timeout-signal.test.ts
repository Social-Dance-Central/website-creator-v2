import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { timeoutSignal } from "@/lib/public/timeout-signal";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("timeoutSignal", () => {
  it("aborts once the deadline passes", () => {
    const t = timeoutSignal(1000);
    vi.advanceTimersByTime(999);
    expect(t.signal.aborted).toBe(false);
    vi.advanceTimersByTime(1);
    expect(t.signal.aborted).toBe(true);
  });

  it("clear() stops the timer without aborting (no lingering timer)", () => {
    const t = timeoutSignal(1000);
    t.clear();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(5000);
    expect(t.signal.aborted).toBe(false);
  });

  it("abort() cancels early and stops the timer", () => {
    const t = timeoutSignal(1000);
    t.abort();
    expect(t.signal.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("does not need AbortSignal.timeout (old iOS Safari)", () => {
    const original: unknown = Object.getOwnPropertyDescriptor(AbortSignal, "timeout")?.value;
    Object.defineProperty(AbortSignal, "timeout", { configurable: true, value: undefined });
    try {
      const t = timeoutSignal(10);
      vi.advanceTimersByTime(10);
      expect(t.signal.aborted).toBe(true);
    } finally {
      Object.defineProperty(AbortSignal, "timeout", { configurable: true, value: original });
    }
  });
});
