// @vitest-environment node
import { describe, it, expect, vi } from "vitest";
import { isFinalAttempt, runJobWithRetry } from "../job-runner.js";

describe("isFinalAttempt", () => {
  it("is false while retries remain", () => {
    expect(isFinalAttempt(0, 3)).toBe(false);
    expect(isFinalAttempt(2, 3)).toBe(false);
  });
  it("is true once retryCount reaches the limit", () => {
    expect(isFinalAttempt(3, 3)).toBe(true);
    expect(isFinalAttempt(4, 3)).toBe(true);
  });
});

describe("runJobWithRetry", () => {
  const job = (retryCount: number, retryLimit = 3) => ({
    data: { jobId: "job-1" },
    retryCount,
    retryLimit,
  });

  it("runs the handler and does not mark failed on success", async () => {
    const onFinalFailure = vi.fn();
    await runJobWithRetry(job(0), () => Promise.resolve(), onFinalFailure);
    expect(onFinalFailure).not.toHaveBeenCalled();
  });

  it("re-throws and does NOT mark failed while retries remain", async () => {
    const onFinalFailure = vi.fn();
    await expect(
      runJobWithRetry(job(1), () => Promise.reject(new Error("boom")), onFinalFailure),
    ).rejects.toThrow("boom");
    expect(onFinalFailure).not.toHaveBeenCalled();
  });

  it("marks failed (with jobId + message) and re-throws on the final attempt", async () => {
    const onFinalFailure = vi.fn(() => Promise.resolve());
    await expect(
      runJobWithRetry(job(3), () => Promise.reject(new Error("boom")), onFinalFailure),
    ).rejects.toThrow("boom");
    expect(onFinalFailure).toHaveBeenCalledWith("job-1", "boom");
  });

  it("normalizes a non-Error rejection into an Error message", async () => {
    const onFinalFailure = vi.fn(() => Promise.resolve());
    await expect(
      // Deliberately reject with a non-Error to exercise the normalization path.
      // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
      runJobWithRetry(job(3), () => Promise.reject("plain string"), onFinalFailure),
    ).rejects.toThrow("plain string");
    expect(onFinalFailure).toHaveBeenCalledWith("job-1", "plain string");
  });
});
