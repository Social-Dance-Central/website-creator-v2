import PgBoss from "pg-boss";
import { queuePolicy, queueRowPolicy, DEAD_LETTER_QUEUE, type QueueName } from "../../shared/queue-policy.js";
import { getLogger } from "../../shared/logger.js";
import { releasePgBoss } from "../../shared/pg-boss-lifecycle.js";
import { env } from "../config/env.js";

/**
 * Shared web-side pg-boss instance.
 *
 * pg-boss is the ONLY thing in this app that opens raw Postgres connections (all
 * `@supabase/supabase-js` calls are HTTP/PostgREST and don't count). `DATABASE_URL`
 * points at Supabase's SESSION-mode pooler, which is capped at a small number of
 * clients (observed `pool_size: 15` — see docs/publish-export-pipeline.md:67-71).
 *
 * Previously every enqueue route did `new PgBoss(...)` per request, each opening
 * its own pool of up to 10 connections (pg-boss's default `max`) and stopping it
 * on the happy path only — a throw before `stop()` leaked the whole pool. Under
 * any concurrency that blew straight past the pooler cap ("max clients reached in
 * session mode").
 *
 * This module keeps ONE lazily-started pg-boss instance for the whole web process
 * and reuses it across all requests, with an explicit small pool cap.
 *
 * Connection budget (must stay under the pooler `pool_size`) — and it must
 * account for DEPLOY OVERLAP: Railway keeps old replicas serving until the new
 * ones pass their healthcheck, so both generations hold pools at once:
 *
 *   2 × (WORKER_DB_POOL_MAX × worker numReplicas + WEB_DB_POOL_MAX × web numReplicas)
 *     + headroom (psql / one ad-hoc script)  ≤  pooler pool_size
 *   2 × (2 × 2 + 2 × 1) = 12 ≤ 15
 *
 * Two connections is plenty here: this instance only `send()`s and answers the
 * readiness `SELECT 1`. Re-run the sum before raising this, WORKER_DB_POOL_MAX
 * (server/worker/index.ts) or either service's numReplicas (railway*.toml).
 */
const WEB_DB_POOL_MAX = 2;

/** Options we forward to pg-boss `send` (subset actually used by the routes). */
type EnqueueOptions = Pick<PgBoss.SendOptions, "retryLimit" | "retryDelay">;

let bossPromise: Promise<PgBoss> | null = null;
/** Set by stopWebBoss(): refuse to build a new pool while the process is exiting. */
let shuttingDown = false;
/** Queues already created this process — createQueue is idempotent but a no-op round-trip is wasteful. */
const ensuredQueues = new Set<string>();

/** True when a queue backend is configured (DATABASE_URL present). */
export function isQueueConfigured(): boolean {
  return !!env.DATABASE_URL;
}

/**
 * Lazily create + start the shared pg-boss instance, memoized so concurrent
 * first-callers await the same start. On a failed start the memo is reset so a
 * later request can retry rather than being stuck on a rejected promise.
 */
function getBoss(): Promise<PgBoss> {
  const url = env.DATABASE_URL;
  if (!url) return Promise.reject(new Error("DATABASE_URL is not set"));
  // A readiness probe or enqueue landing between stopWebBoss() and process.exit
  // must not open a fresh pool against the session pooler moments before exit.
  if (shuttingDown) return Promise.reject(new Error("web queue is shutting down"));
  if (!bossPromise) {
    // pg-boss forwards these options to node-postgres, although its published
    // types omit the timeout fields. Bound pool acquisition, socket stalls, and
    // server execution for both readiness and normal queue operations.
    const options = {
      connectionString: url,
      max: WEB_DB_POOL_MAX,
      connectionTimeoutMillis: 5_000,
      idleTimeoutMillis: 10_000,
      query_timeout: 10_000,
      statement_timeout: 10_000,
      // Distinguish web vs worker sessions in pg_stat_activity (default: "pgboss").
      application_name: "pgboss-web",
      // The web side only enqueues. Nothing here schedules cron jobs (pg-boss's
      // default `schedule: true` adds an internal __pgboss__send-it poller +
      // cron/clock-skew intervals), and queue maintenance (expire/archive/drop)
      // is the worker's job — its 10 s statement_timeout above would be the
      // wrong bound for those sweeps anyway.
      schedule: false,
      supervise: false,
    };
    const boss = new PgBoss(options);
    boss.on("error", (err) => {
      getLogger().error({ err }, "pg-boss error");
    });
    bossPromise = boss
      .start()
      .then(() => boss)
      .catch(async (err: unknown) => {
        bossPromise = null;
        // A failed start() leaves pg-boss permanently "starting" and makes its
        // stop() a no-op — the pool it opened would leak (and every readiness
        // poll / enqueue would stack another one) unless closed directly.
        await releasePgBoss(boss, (e, msg) => { getLogger().warn({ err: e }, msg); });
        throw err;
      });
  }
  return bossPromise;
}

/**
 * Enqueue a job on the shared web pg-boss instance, creating the queue on first
 * use (pg-boss v10 requires queues to exist before `send()`; createQueue is
 * idempotent). Reuses the single process-wide pool — no per-request connections.
 */
export async function enqueue(
  queue: QueueName,
  data: object,
  options?: EnqueueOptions,
): Promise<void> {
  const boss = await getBoss();
  if (!ensuredQueues.has(queue)) {
    await boss.createQueue(DEAD_LETTER_QUEUE);
    await boss.createQueue(queue, queueRowPolicy(queue));
    ensuredQueues.add(queue);
  }
  const id = await boss.send(queue, data, { ...queuePolicy(queue), ...options });
  if (!id) throw new Error("Job was not accepted by the queue");
}

/**
 * Enqueue many jobs on the SAME queue in a single round-trip, via pg-boss
 * v10's `insert()` (a single `INSERT ... SELECT * FROM json_to_recordset($1)`
 * against the queue table, unlike `send()`'s one-row-at-a-time `insertJob`).
 * Used where a single request needs N same-queue jobs (e.g. one gallery
 * drop's worth of image keys) — awaiting one `enqueue()` per item would
 * serialize N round-trips against the small 2-connection web pool.
 *
 * Applies the SAME retry/expiry/dead-letter policy `enqueue()` applies per
 * item via {@link queuePolicy}, spelled out on every job row so it does not
 * depend on the queue-row fallback `insertJobs` would otherwise COALESCE onto
 * (`retryLimit`/`retryDelay`/`retryBackoff`/`expireInSeconds`/`deadLetter` are
 * columns `json_to_recordset` accepts directly — verified against pg-boss
 * 10.4.2's `insertJobs` SQL in node_modules/pg-boss/src/plans.js).
 *
 * Only safe for `standard`-policy queues: `insert()` has no singleton/`short`
 * dedup handling (that's `send()`-only), so a `short`-policy queue routed
 * through here could double-enqueue instead of collapsing onto one slot.
 */
export async function enqueueMany(
  queue: QueueName,
  items: object[],
): Promise<void> {
  if (items.length === 0) return;
  const rowPolicy = queueRowPolicy(queue);
  if (rowPolicy.policy !== "standard") {
    throw new Error(`enqueueMany only supports standard-policy queues, got "${queue}" (${String(rowPolicy.policy)})`);
  }
  const boss = await getBoss();
  if (!ensuredQueues.has(queue)) {
    await boss.createQueue(DEAD_LETTER_QUEUE);
    await boss.createQueue(queue, rowPolicy);
    ensuredQueues.add(queue);
  }
  const policy = queuePolicy(queue);
  const jobs: PgBoss.JobInsert[] = items.map((data) => ({
    name: queue,
    data,
    retryLimit: policy.retryLimit,
    retryDelay: policy.retryDelay,
    retryBackoff: policy.retryBackoff,
    expireInSeconds: policy.expireInSeconds,
    deadLetter: policy.deadLetter,
  }));
  await boss.insert(jobs);
}

/**
 * Liveness probe for the Postgres backend, reusing the shared pg-boss pool.
 *
 * pg-boss is the only thing that opens raw Postgres connections here, and it
 * exposes `executeSql` on its already-warmed, budget-capped pool — so a `SELECT 1`
 * is a true round-trip that opens no new sockets (respecting the session-pooler
 * cap). Rejects if the DB is unreachable. Used by the /readiness endpoint; callers
 * should treat a missing `DATABASE_URL` (see `isQueueConfigured`) as not-configured
 * rather than calling this.
 */
export async function checkQueueConnection(signal?: AbortSignal): Promise<void> {
  signal?.throwIfAborted();
  const boss = await getBoss();
  // Startup may finish after the readiness deadline. Do not enqueue a stale
  // SELECT behind real work when the caller has already timed out.
  signal?.throwIfAborted();
  await boss.getDb().executeSql("SELECT 1", []);
}

/**
 * Stop the shared instance (graceful) if it was ever started. Called from the
 * web server's shutdown handler so connections are released cleanly on redeploy.
 */
export async function stopWebBoss(): Promise<void> {
  shuttingDown = true;
  if (!bossPromise) return;
  const pending = bossPromise;
  bossPromise = null;
  ensuredQueues.clear();
  let boss: PgBoss;
  try {
    boss = await pending;
  } catch {
    // start() failed: its catch above already released the pool.
    return;
  }
  try {
    await boss.stop({ graceful: true, timeout: 5_000 });
  } catch (err) {
    getLogger().warn({ err }, "pg-boss stop during shutdown failed");
  }
  // Belt and braces: if graceful stop rejected before reaching its pool close
  // (e.g. failWip() threw), close the pool directly. No-op after a clean stop.
  await releasePgBoss(boss, (e, msg) => { getLogger().warn({ err: e }, msg); });
}
