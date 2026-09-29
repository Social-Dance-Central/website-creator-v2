// @vitest-environment node
/**
 * Unit tests for server/shared/pg-boss-lifecycle.ts — the pure helpers the
 * worker and web service use to survive Supabase session-pooler exhaustion at
 * startup: transient-error classification, jittered backoff, pool release for
 * every pg-boss state, and the bounded connect-retry loop.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import type PgBoss from "pg-boss";
import {
  RELEASE_STEP_TIMEOUT_MS,
  STARTUP_BACKOFF,
  backoffDelayMs,
  connectWithRetry,
  createTransientErrorRateLimiter,
  isTransientDbError,
  releasePgBoss,
  type BackoffPolicy,
} from "../pg-boss-lifecycle.js";

const withCode = (message: string, code: string): Error =>
  Object.assign(new Error(message), { code });

describe("isTransientDbError", () => {
  it("matches the Supavisor session-pooler cap message, with or without a SQLSTATE", () => {
    const msg =
      "(EMAXCONNSESSION) max clients reached in session mode - max clients are limited to pool_size: 15";
    expect(isTransientDbError(new Error(msg))).toBe(true);
    expect(isTransientDbError(withCode(msg, "XX000"))).toBe(true);
  });

  it("matches Postgres capacity / connection SQLSTATEs", () => {
    expect(isTransientDbError(withCode("too many clients already", "53300"))).toBe(true);
    expect(isTransientDbError(withCode("the database system is starting up", "57P03"))).toBe(true);
    expect(isTransientDbError(withCode("connection failure", "08006"))).toBe(true);
  });

  it("matches lock/serialization conflicts from concurrent pg-boss migrations", () => {
    expect(isTransientDbError(withCode("canceling statement due to lock timeout", "55P03"))).toBe(true);
    expect(isTransientDbError(withCode("deadlock detected", "40P01"))).toBe(true);
    expect(isTransientDbError(withCode("could not serialize access", "40001"))).toBe(true);
    // statement_timeout stays fail-fast on purpose.
    expect(isTransientDbError(withCode("canceling statement due to statement timeout", "57014"))).toBe(false);
  });

  it("matches Node socket errors by code", () => {
    expect(isTransientDbError(withCode("connect ECONNREFUSED 127.0.0.1:5432", "ECONNREFUSED"))).toBe(true);
    expect(isTransientDbError(withCode("connect ETIMEDOUT", "ETIMEDOUT"))).toBe(true);
  });

  it("walks the cause chain (pg-pool wraps connect timeouts)", () => {
    const err = new Error("Connection terminated due to connection timeout", {
      cause: withCode("connect ETIMEDOUT", "ETIMEDOUT"),
    });
    expect(isTransientDbError(err)).toBe(true);
    const wrapped = new Error("startup failed", { cause: new Error("max clients reached") });
    expect(isTransientDbError(wrapped)).toBe(true);
  });

  it("rejects auth, unknown and non-error values", () => {
    expect(isTransientDbError(withCode('password authentication failed for user "postgres"', "28P01"))).toBe(false);
    expect(isTransientDbError(new Error("DB connection failed"))).toBe(false);
    expect(isTransientDbError(null)).toBe(false);
    expect(isTransientDbError("max clients reached")).toBe(false);
  });

  it("does not recurse forever on a cyclic cause chain", () => {
    const a: Error & { cause?: unknown } = new Error("a");
    const b: Error & { cause?: unknown } = new Error("b");
    a.cause = b;
    b.cause = a;
    expect(isTransientDbError(a)).toBe(false);
  });
});

describe("createTransientErrorRateLimiter", () => {
  it("stays quiet below the threshold and escalates on reaching it", () => {
    const clock = 0;
    const limiter = createTransientErrorRateLimiter({ windowMs: 1_000, threshold: 3, now: () => clock });
    expect(limiter.record()).toEqual({ escalate: false, count: 1 });
    expect(limiter.record()).toEqual({ escalate: false, count: 2 });
    expect(limiter.record()).toEqual({ escalate: true, count: 3 });
  });

  it("edge-triggers: a sustained burst escalates once, not on every subsequent error", () => {
    const clock = 0;
    const limiter = createTransientErrorRateLimiter({ windowMs: 10_000, threshold: 2, now: () => clock });
    expect(limiter.record().escalate).toBe(false);
    expect(limiter.record().escalate).toBe(true); // window cleared here
    // Still within the window, but the count restarts after escalation.
    expect(limiter.record()).toEqual({ escalate: false, count: 1 });
  });

  it("drops errors older than the window so an intermittent blip never escalates", () => {
    let clock = 0;
    const limiter = createTransientErrorRateLimiter({ windowMs: 1_000, threshold: 2, now: () => clock });
    expect(limiter.record()).toEqual({ escalate: false, count: 1 });
    clock += 1_500; // the first record is now outside the window
    expect(limiter.record()).toEqual({ escalate: false, count: 1 });
  });

  it("defaults to 10 errors within 5 minutes", () => {
    let clock = 0;
    const limiter = createTransientErrorRateLimiter({ now: () => clock });
    for (let i = 0; i < 9; i++) expect(limiter.record().escalate).toBe(false);
    expect(limiter.record()).toEqual({ escalate: true, count: 10 });
    // Just under the 5-minute window keeps the burst together.
    clock += 299_000;
    const limiter2 = createTransientErrorRateLimiter({ now: () => clock });
    expect(limiter2.record().count).toBe(1);
  });
});

describe("backoffDelayMs", () => {
  const policy: BackoffPolicy = { baseDelayMs: 1_000, maxDelayMs: 15_000, maxElapsedMs: 75_000, maxAttempts: 8 };

  it("stays within [cap/2, cap] where cap doubles per attempt", () => {
    expect(backoffDelayMs(1, policy, () => 0)).toBe(500);
    expect(backoffDelayMs(1, policy, () => 1)).toBe(1_000);
    expect(backoffDelayMs(2, policy, () => 0)).toBe(1_000);
    expect(backoffDelayMs(3, policy, () => 1)).toBe(4_000);
  });

  it("caps at maxDelayMs for late attempts", () => {
    expect(backoffDelayMs(8, policy, () => 1)).toBe(15_000);
    expect(backoffDelayMs(8, policy, () => 0)).toBe(7_500);
  });

  it("never fires instantly (half-floor) and treats attempt < 1 as attempt 1", () => {
    expect(backoffDelayMs(0, policy, () => 0)).toBe(500);
    expect(backoffDelayMs(1, policy, () => 0)).toBeGreaterThan(0);
  });

  it("STARTUP_BACKOFF completes within Railway's 120 s healthcheck window", () => {
    // The loop stops sleeping once elapsed + next delay would pass maxElapsedMs,
    // so the worst case is maxElapsedMs of backoff/attempts PLUS one final
    // attempt: the worker's 10 s connect timeout and a bounded two-step release.
    const workerConnectTimeoutMs = 10_000;
    const finalAttemptMs = workerConnectTimeoutMs + 2 * RELEASE_STEP_TIMEOUT_MS;
    expect(STARTUP_BACKOFF.maxElapsedMs + finalAttemptMs).toBeLessThan(120_000);
    // And the per-sleep ceiling never exceeds the elapsed budget on its own.
    expect(backoffDelayMs(STARTUP_BACKOFF.maxAttempts, STARTUP_BACKOFF, () => 1))
      .toBeLessThanOrEqual(STARTUP_BACKOFF.maxDelayMs);
  });
});

/** A pg-boss stand-in exposing only what releasePgBoss touches. */
function fakeBoss(overrides: { stop?: () => Promise<void>; db?: unknown } = {}) {
  const stop = vi.fn(overrides.stop ?? (async () => undefined));
  const db = overrides.db ?? { opened: true, close: vi.fn(async () => undefined) };
  const boss = { stop, getDb: () => db } as unknown as PgBoss;
  return { boss, stop, db: db as { opened?: boolean; close?: ReturnType<typeof vi.fn> } };
}

describe("releasePgBoss", () => {
  afterEach(() => { vi.useRealTimers(); });

  it("stops a started instance without waiting for in-flight work, then closes the pool if still open", async () => {
    const { boss, stop, db } = fakeBoss();
    await releasePgBoss(boss);
    expect(stop).toHaveBeenCalledWith({ graceful: false });
    expect(db.close).toHaveBeenCalledTimes(1);
  });

  it("skips the direct close when stop() already closed the pool (real pg-boss flips db.opened)", async () => {
    const db = { opened: true, close: vi.fn(async () => { db.opened = false; }) };
    const { boss } = fakeBoss({ stop: async () => { await db.close(); }, db });
    await releasePgBoss(boss);
    expect(db.close).toHaveBeenCalledTimes(1);
  });

  it("bounds a stop() that never settles so the caller cannot hang", async () => {
    vi.useFakeTimers();
    const close = vi.fn(async () => undefined);
    const { boss } = fakeBoss({ stop: () => new Promise<void>(() => {}), db: { opened: true, close } });
    const log = vi.fn();
    const pending = releasePgBoss(boss, log);
    await vi.advanceTimersByTimeAsync(RELEASE_STEP_TIMEOUT_MS + 10);
    await pending;
    expect(log).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringMatching(/stop timed out/) }), expect.any(String));
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("bounds a pool close that never settles", async () => {
    vi.useFakeTimers();
    const { boss } = fakeBoss({ db: { opened: true, close: () => new Promise<void>(() => {}) } });
    const log = vi.fn();
    const pending = releasePgBoss(boss, log);
    await vi.advanceTimersByTimeAsync(RELEASE_STEP_TIMEOUT_MS + 10);
    await pending;
    expect(log).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringMatching(/close timed out/) }), expect.any(String));
  });

  it("skips close when the pool was never opened (Db.close would dereference a missing pool)", async () => {
    const close = vi.fn(async () => undefined);
    const { boss } = fakeBoss({ db: { opened: false, close } });
    await releasePgBoss(boss);
    expect(close).not.toHaveBeenCalled();
  });

  it("tolerates a Db without close() (custom db adapters)", async () => {
    const { boss } = fakeBoss({ db: { executeSql: async () => ({ rows: [] }) } });
    await expect(releasePgBoss(boss)).resolves.toBeUndefined();
  });

  it("swallows stop and close failures, reporting them to the log callback", async () => {
    const close = vi.fn(async () => { throw new Error("close boom"); });
    const { boss } = fakeBoss({
      stop: async () => { throw new Error("stop boom"); },
      db: { opened: true, close },
    });
    const log = vi.fn();
    await expect(releasePgBoss(boss, log)).resolves.toBeUndefined();
    expect(close).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledTimes(2);
    expect(log.mock.calls[0]?.[1]).toMatch(/stop failed/);
    expect(log.mock.calls[1]?.[1]).toMatch(/close failed/);
  });
});

describe("connectWithRetry", () => {
  const fast: BackoffPolicy = { baseDelayMs: 100, maxDelayMs: 400, maxElapsedMs: 10_000, maxAttempts: 4 };
  const transient = () => new Error("max clients reached in session mode");

  it("returns the first successful attempt and never sleeps", async () => {
    const sleep = vi.fn(async () => undefined);
    const attempt = vi.fn(async () => "boss");
    await expect(connectWithRetry({ attempt, sleep, policy: fast })).resolves.toBe("boss");
    expect(attempt).toHaveBeenCalledTimes(1);
    expect(attempt).toHaveBeenCalledWith(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("retries a transient failure after the computed backoff and reports it via onRetry", async () => {
    const sleep = vi.fn(async () => undefined);
    const onRetry = vi.fn();
    const err = transient();
    const attempt = vi.fn()
      .mockRejectedValueOnce(err)
      .mockResolvedValueOnce("boss");
    await expect(
      connectWithRetry({ attempt, sleep, onRetry, policy: fast, random: () => 1 }),
    ).resolves.toBe("boss");
    expect(attempt).toHaveBeenCalledTimes(2);
    expect(attempt).toHaveBeenNthCalledWith(2, 2);
    expect(sleep).toHaveBeenCalledWith(100);
    expect(onRetry).toHaveBeenCalledWith({ attempt: 1, delayMs: 100, err });
  });

  it("rethrows a non-transient error immediately without sleeping", async () => {
    const sleep = vi.fn(async () => undefined);
    const err = Object.assign(new Error("password authentication failed"), { code: "28P01" });
    const attempt = vi.fn().mockRejectedValue(err);
    await expect(connectWithRetry({ attempt, sleep, policy: fast })).rejects.toBe(err);
    expect(attempt).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("gives up after maxAttempts and rethrows the last original error", async () => {
    const sleep = vi.fn(async () => undefined);
    const errors = [transient(), transient(), transient(), transient()];
    let i = 0;
    const attempt = vi.fn(async () => { throw errors[i++] ?? transient(); });
    await expect(connectWithRetry({ attempt, sleep, policy: fast })).rejects.toBe(errors[3]);
    expect(attempt).toHaveBeenCalledTimes(4);
    expect(sleep).toHaveBeenCalledTimes(3);
  });

  it("gives up when the next delay would exceed maxElapsedMs", async () => {
    let clock = 0;
    const sleep = vi.fn(async (ms: number) => { clock += ms; });
    const attempt = vi.fn().mockRejectedValue(transient());
    const policy: BackoffPolicy = { baseDelayMs: 1_000, maxDelayMs: 1_000, maxElapsedMs: 2_500, maxAttempts: 99 };
    await expect(
      connectWithRetry({ attempt, sleep, policy, now: () => clock, random: () => 1 }),
    ).rejects.toThrow(/max clients/);
    // attempt 1 fails @0 → sleep 1000; attempt 2 fails @1000 → sleep 1000;
    // attempt 3 fails @2000 → 2000 + 1000 > 2500 → give up.
    expect(attempt).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledTimes(2);
  });

  it("honours a custom isRetryable predicate", async () => {
    const sleep = vi.fn(async () => undefined);
    const attempt = vi.fn()
      .mockRejectedValueOnce(new Error("custom transient"))
      .mockResolvedValueOnce("ok");
    await expect(
      connectWithRetry({ attempt, sleep, policy: fast, isRetryable: (e) => (e as Error).message === "custom transient" }),
    ).resolves.toBe("ok");
    expect(sleep).toHaveBeenCalledTimes(1);
  });

  it("uses a real timer sleep by default", async () => {
    const attempt = vi.fn()
      .mockRejectedValueOnce(transient())
      .mockResolvedValueOnce("ok");
    const policy: BackoffPolicy = { baseDelayMs: 2, maxDelayMs: 2, maxElapsedMs: 1_000, maxAttempts: 3 };
    await expect(connectWithRetry({ attempt, policy })).resolves.toBe("ok");
  });
});
