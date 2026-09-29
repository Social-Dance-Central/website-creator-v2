/**
 * pg-boss lifecycle helpers shared by the worker and the web service.
 *
 * Why this exists: `DATABASE_URL` is the Supabase SESSION-mode pooler, whose
 * client cap (`pool_size`, observed 15) is shared by every replica of both
 * services. Two pg-boss facts make startup fragile against that cap:
 *
 *   1. One `PgBoss` instance owns exactly one `pg.Pool`. If `start()` fails,
 *      pg-boss leaves the instance permanently "starting": a second `start()`
 *      silently returns, and `stop()` is a no-op because it still believes it
 *      is stopped — so the pool it may have opened is never `end()`ed.
 *      → Always build a FRESH instance per attempt and release the old one
 *        with {@link releasePgBoss}, which closes the pool directly.
 *   2. During a deploy, old replicas keep polling (never idle) until the new
 *      ones pass the healthcheck, which needs pg-boss connected. Hitting the
 *      cap in that window is transient ("max clients reached in session mode")
 *      and should be retried with backoff rather than crash-looping.
 *      → {@link connectWithRetry} + {@link isTransientDbError}.
 *
 * Everything here is pure (no logger/Sentry import) so both services can reuse
 * it and tests can drive it with injected clocks.
 */
import type PgBoss from "pg-boss";

/** Optional sink for swallowed release errors (`(err, msg) => void`). */
export type LifecycleLog = (err: unknown, msg: string) => void;

/**
 * Messages that mean "the database/pooler is not accepting us right now" —
 * capacity, connect timeouts, socket resets, DNS blips. The Supavisor
 * `EMAXCONNSESSION` error is matched on message: its SQLSTATE is unverified,
 * so the regex is the load-bearing match. Broaden it if Sentry shows a new
 * transient pattern.
 */
const TRANSIENT_MESSAGE =
  /max clients reached|too many connections|remaining connection slots|connection slots are reserved|database system is (?:starting|shutting)|timeout exceeded when trying to connect|connection terminated|lock timeout|deadlock detected|could not serialize|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|EPIPE|EHOSTUNREACH/i;

/**
 * SQLSTATE classes 53 (insufficient resources) / 57P03 / 08 (connection),
 * lock/serialization conflicts (55P03, 40001, 40P01 — several replicas running
 * the pg-boss migration under its 30 s advisory lock on the same deploy), and
 * Node syscall codes. Deliberately NOT 57014 (statement_timeout): that should
 * stay fail-fast.
 */
const TRANSIENT_CODES = new Set<string>([
  "53300",
  "57P03",
  "08000",
  "08001",
  "08003",
  "08006",
  "55P03",
  "40001",
  "40P01",
  "ECONNRESET",
  "ECONNREFUSED",
  "ETIMEDOUT",
  "EAI_AGAIN",
  "EPIPE",
  "EHOSTUNREACH",
]);

/**
 * True when `err` (or anything in its `cause` chain — pg-pool wraps connect
 * timeouts that way) looks like a transient connection/capacity failure that
 * is worth retrying. Auth, syntax, migration and unknown errors are NOT
 * transient: retrying them only delays the crash Railway needs to see.
 */
export function isTransientDbError(err: unknown, depth = 0): boolean {
  if (!err || typeof err !== "object" || depth > 5) return false;
  const { code, message, cause } = err as { code?: unknown; message?: unknown; cause?: unknown };
  if (typeof code === "string" && TRANSIENT_CODES.has(code)) return true;
  if (typeof message === "string" && TRANSIENT_MESSAGE.test(message)) return true;
  return isTransientDbError(cause, depth + 1);
}

export interface TransientErrorRateLimiterOptions {
  /** Trailing window over which transient errors are counted. Default 5 min. */
  windowMs?: number;
  /** Escalate once the window count reaches this many. Default 10. */
  threshold?: number;
  /** Injectable clock for tests. */
  now?: () => number;
}

export interface TransientErrorRateLimiter {
  /**
   * Record one transient error at `now()`. Returns the number of transient
   * errors within the trailing `windowMs` and whether this one should
   * ESCALATE (the window count reached `threshold`). Escalation is
   * edge-triggered: it clears the window when it fires, so a sustained burst
   * escalates ONCE rather than on every subsequent error.
   */
  record: () => { escalate: boolean; count: number };
}

/**
 * Sliding-window counter that decides when a stream of transient DB errors has
 * become a SUSTAINED problem worth surfacing.
 *
 * A lone connect-timeout blip from the session pooler is self-recovering noise
 * (pg-boss retries on its next poll/maintenance sweep), but a genuine pooler
 * exhaustion produces a rapid burst. Callers log every transient error at warn
 * level and escalate to Sentry only when `record()` returns `escalate: true`,
 * so the routine blip stays quiet while a real regression still pages. Pure +
 * injectable clock so it is unit-testable, matching the rest of this module.
 */
export function createTransientErrorRateLimiter(
  opts: TransientErrorRateLimiterOptions = {},
): TransientErrorRateLimiter {
  const windowMs = opts.windowMs ?? 300_000;
  const threshold = opts.threshold ?? 10;
  const now = opts.now ?? Date.now;
  let timestamps: number[] = [];
  return {
    record() {
      const t = now();
      const cutoff = t - windowMs;
      timestamps = timestamps.filter((ts) => ts > cutoff);
      timestamps.push(t);
      const count = timestamps.length;
      if (count >= threshold) {
        // Edge-trigger: clear so the next escalation needs a fresh burst.
        timestamps = [];
        return { escalate: true, count };
      }
      return { escalate: false, count };
    },
  };
}

export interface BackoffPolicy {
  /** Delay ceiling for attempt 1 (doubles per attempt, capped at maxDelayMs). */
  baseDelayMs: number;
  maxDelayMs: number;
  /** Give up once elapsed time + the next delay would exceed this. */
  maxElapsedMs: number;
  maxAttempts: number;
}

/**
 * Startup budget: ≤ 8 attempts; the loop stops sleeping once elapsed time plus
 * the next delay would pass 75 s, so the worst case is ~75 s of backoff plus
 * ONE final attempt (its connect timeout + a bounded release) — ~90 s with the
 * worker's 10 s connectionTimeoutMillis. That must stay under Railway's worker
 * `healthcheckTimeout` (120 s, railway.worker.toml) so a replica that keeps
 * failing is still recycled by the platform in time, while a deploy-overlap
 * blip (old replicas draining for a few seconds) is absorbed in-process
 * without a crash/restart cycle.
 */
export const STARTUP_BACKOFF: BackoffPolicy = {
  baseDelayMs: 1_000,
  maxDelayMs: 15_000,
  maxElapsedMs: 75_000,
  maxAttempts: 8,
};

/**
 * Exponential backoff with "equal jitter": between half and all of
 * `min(maxDelayMs, baseDelayMs × 2^(attempt−1))`. The half floor guarantees a
 * retry never fires instantly (which would just re-hit the exhausted pooler).
 * `attempt` is 1-based. `random` is injectable for deterministic tests.
 */
export function backoffDelayMs(
  attempt: number,
  policy: BackoffPolicy,
  random: () => number = Math.random,
): number {
  const exp = policy.baseDelayMs * 2 ** Math.max(0, attempt - 1);
  const cap = Math.min(policy.maxDelayMs, exp);
  return Math.floor(cap * (0.5 + 0.5 * random()));
}

/** The undocumented surface of pg-boss's internal Db we need to close a pool. */
interface ReleasableDb {
  opened?: boolean;
  close?: () => Promise<void>;
}

/** Upper bound on each release step. pg-boss offers no bound of its own here. */
export const RELEASE_STEP_TIMEOUT_MS = 2_000;

/** Reject `p` if it has not settled within `ms` (the timer never keeps the process alive). */
function withDeadline<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => { reject(new Error(`${label} timed out after ${String(ms)}ms`)); }, ms);
    timer.unref();
  });
  return Promise.race([p, deadline]).finally(() => { clearTimeout(timer); });
}

/**
 * Release every Postgres socket a PgBoss instance may hold, whatever state
 * `start()` left it in. Never throws and never hangs (each step is bounded by
 * RELEASE_STEP_TIMEOUT_MS — pg-boss's `stop({ graceful: false })` ignores its
 * `timeout`/`wait` options and `pool.end()` waits for checked-out clients, so
 * a wedged query would otherwise stall the caller forever); failures go to
 * `log`.
 *
 * - `start()` succeeded → `stop({ graceful: false })` clears its intervals and
 *   closes the pool.
 * - `start()` failed → `stop()` is a no-op (pg-boss still thinks it's stopped),
 *   so close the pool directly. Guarded on `db.opened` because `Db.close()`
 *   dereferences `this.pool`, which only exists after `open()`.
 */
export async function releasePgBoss(boss: PgBoss, log?: LifecycleLog): Promise<void> {
  try {
    await withDeadline(boss.stop({ graceful: false }), RELEASE_STEP_TIMEOUT_MS, "pg-boss stop");
  } catch (err) {
    log?.(err, "pg-boss stop failed during release");
  }
  try {
    const db = boss.getDb() as PgBoss.Db & ReleasableDb;
    if (db.opened === true && typeof db.close === "function") {
      await withDeadline(db.close(), RELEASE_STEP_TIMEOUT_MS, "pg-boss pool close");
    }
  } catch (err) {
    log?.(err, "pg-boss pool close failed during release");
  }
}

export interface RetryInfo {
  /** The attempt that just failed (1-based). */
  attempt: number;
  /** How long we will wait before the next attempt. */
  delayMs: number;
  err: unknown;
}

export interface ConnectWithRetryOptions<T> {
  /**
   * One connect attempt. MUST build a fresh PgBoss per call and release it
   * (see {@link releasePgBoss}) before rejecting — this helper never sees the
   * instance and cannot clean up for you.
   */
  attempt: (attempt: number) => Promise<T>;
  /** Called before each sleep; use it to log and update readiness state. */
  onRetry?: (info: RetryInfo) => void;
  policy?: BackoffPolicy;
  /** Defaults to {@link isTransientDbError}. */
  isRetryable?: (err: unknown) => boolean;
  /** Injectable for tests (fake timers). */
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  random?: () => number;
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => { setTimeout(resolve, ms); });

/**
 * Run `attempt` until it resolves, retrying only transient DB errors with
 * bounded backoff. Rethrows the ORIGINAL error (unwrapped, so Sentry keeps the
 * real message) when the error is not retryable, `maxAttempts` is reached, or
 * the next delay would push past `maxElapsedMs`.
 */
export async function connectWithRetry<T>(opts: ConnectWithRetryOptions<T>): Promise<T> {
  const policy = opts.policy ?? STARTUP_BACKOFF;
  const isRetryable = opts.isRetryable ?? isTransientDbError;
  const sleep = opts.sleep ?? defaultSleep;
  const now = opts.now ?? Date.now;
  const startedAt = now();

  for (let attempt = 1; ; attempt++) {
    try {
      return await opts.attempt(attempt);
    } catch (err) {
      if (!isRetryable(err) || attempt >= policy.maxAttempts) throw err;
      const delayMs = backoffDelayMs(attempt, policy, opts.random);
      if (now() - startedAt + delayMs > policy.maxElapsedMs) throw err;
      opts.onRetry?.({ attempt, delayMs, err });
      await sleep(delayMs);
    }
  }
}
