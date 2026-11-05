// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEADLINE_PASSED, softDeadline } from "../soft-deadline.js";

describe("softDeadline", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns the value when the promise settles first and clears its timer", async () => {
    const onTimeout = vi.fn();
    await expect(softDeadline(Promise.resolve("done"), 1_000, onTimeout)).resolves.toBe("done");
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(onTimeout).not.toHaveBeenCalled();
  });

  it("resolves (does not reject) once the deadline passes, and reports it", async () => {
    const onTimeout = vi.fn();
    const result = softDeadline(new Promise<string>(() => undefined), 1_000, onTimeout);
    await vi.advanceTimersByTimeAsync(999);
    expect(onTimeout).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await expect(result).resolves.toBe(DEADLINE_PASSED);
    expect(onTimeout).toHaveBeenCalledTimes(1);
  });

  it("propagates a rejection that happens before the deadline", async () => {
    await expect(softDeadline(Promise.reject(new Error("boom")), 1_000)).rejects.toThrow("boom");
    expect(vi.getTimerCount()).toBe(0);
  });
});
