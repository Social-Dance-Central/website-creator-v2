import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { abortable, DATA_PLANE_TIMEOUT_MS, withDeadline } from "../deadline.js";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("withDeadline", () => {
  it("settles like the promise when it wins, and clears its timer", async () => {
    const result = withDeadline(Promise.resolve("ok"), 1000, "step");
    await expect(result).resolves.toBe("ok");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("passes the promise's own rejection through untouched", async () => {
    const failure = new Error("boom");
    await expect(withDeadline(Promise.reject(failure), 1000, "step")).rejects.toBe(failure);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("rejects with '<label> timed out after <ms>ms' when the deadline wins", async () => {
    const result = withDeadline(new Promise(() => undefined), 250, "pg-boss stop");
    const caught = result.catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(250);
    const error = await caught;
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe("pg-boss stop timed out after 250ms");
  });

  it("uses a caller-supplied message and calls onTimeout with the same error before rejecting", async () => {
    const onTimeout = vi.fn();
    const result = withDeadline(new Promise(() => undefined), 100, "ignored", { message: "probe timeout", onTimeout });
    const caught = result.catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(100);
    const error = await caught;
    expect((error as Error).message).toBe("probe timeout");
    expect(onTimeout).toHaveBeenCalledWith(error);
  });

  it("aborts a transport through onTimeout", async () => {
    const controller = new AbortController();
    const result = withDeadline(new Promise(() => undefined), 50, "x", { onTimeout: (error) => { controller.abort(error); } });
    const caught = result.catch(() => undefined);
    await vi.advanceTimersByTimeAsync(50);
    await caught;
    expect(controller.signal.aborted).toBe(true);
  });

  it("unrefs the timer by default (never keeps a Node process alive) and keeps it with ref: true", () => {
    const unref = vi.fn();
    const real = globalThis.setTimeout;
    const spy = vi.spyOn(globalThis, "setTimeout").mockImplementation(((fn: () => void, ms: number) => {
      const timer = real(fn, ms) as unknown as { unref?: () => void };
      timer.unref = unref;
      return timer;
    }) as unknown as typeof setTimeout);
    void withDeadline(new Promise(() => undefined), 10, "a");
    expect(unref).toHaveBeenCalledTimes(1);
    void withDeadline(new Promise(() => undefined), 10, "b", { ref: true });
    expect(unref).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });
});

describe("abortable (fails closed)", () => {
  it("hands the signal to a builder that supports abortSignal and returns its result", () => {
    const signal = new AbortController().signal;
    const result = Promise.resolve({ data: 1 });
    const abortSignal = vi.fn(() => result);
    const builder = Object.assign(Promise.resolve({ data: 0 }), { abortSignal });
    expect(abortable(builder, signal)).toBe(result);
    expect(abortSignal).toHaveBeenCalledWith(signal);
  });

  it("throws for a builder without abortSignal instead of running it with no deadline", () => {
    expect(() => abortable(Promise.resolve({ data: 0 }), new AbortController().signal)).toThrow(/no abortSignal/);
  });

  it("shares one 30 s data-plane ceiling", () => {
    expect(DATA_PLANE_TIMEOUT_MS).toBe(30_000);
  });
});
