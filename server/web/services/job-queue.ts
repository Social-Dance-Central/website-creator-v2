import PgBoss from "pg-boss";
import { queuePolicy, DEAD_LETTER_QUEUE } from "../../shared/queue-policy.js";
import { getLogger } from "../../shared/logger.js";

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
 * Connection budget (must stay under the pooler `pool_size`): worker replicas ×
 * its per-replica `max` (see server/worker/index.ts) + WEB_DB_POOL_MAX. Keep the
 * total comfortably below the pooler cap when changing replica counts or these
 * numbers.
 */
const WEB_DB_POOL_MAX = 3;

/** Options we forward to pg-boss `send` (subset actually used by the routes). */
type EnqueueOptions = Pick<PgBoss.SendOptions, "retryLimit" | "retryDelay">;

let bossPromise: Promise<PgBoss> | null = null;
/** Queues already created this process — createQueue is idempotent but a no-op round-trip is wasteful. */
const ensuredQueues = new Set<string>();

/** True when a queue backend is configured (DATABASE_URL present). */
export function isQueueConfigured(): boolean {
  return !!process.env.DATABASE_URL;
}

/**
 * Lazily create + start the shared pg-boss instance, memoized so concurrent
 * first-callers await the same start. On a failed start the memo is reset so a
 * later request can retry rather than being stuck on a rejected promise.
 */
function getBoss(): Promise<PgBoss> {
  const url = process.env.DATABASE_URL;
  if (!url) return Promise.reject(new Error("DATABASE_URL is not set"));
  if (!bossPromise) {
    // pg-boss forwards these options to node-postgres, although its published
    // types omit the timeout fields. Bound pool acquisition, socket stalls, and
    // server execution for both readiness and normal queue operations.
    const options = {
      connectionString: url,
      max: WEB_DB_POOL_MAX,
      connectionTimeoutMillis: 5_000,
      query_timeout: 10_000,
      statement_timeout: 10_000,
    };
    const boss = new PgBoss(options);
    boss.on("error", (err) => {
      getLogger().error({ err }, "pg-boss error");
    });
    bossPromise = boss
      .start()
      .then(() => boss)
      .catch((err: unknown) => {
        bossPromise = null;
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
  queue: string,
  data: object,
  options?: EnqueueOptions,
): Promise<void> {
  const boss = await getBoss();
  if (!ensuredQueues.has(queue)) {
    await boss.createQueue(DEAD_LETTER_QUEUE);
    await boss.createQueue(queue);
    ensuredQueues.add(queue);
  }
  const id = await boss.send(queue, data, { ...queuePolicy(queue), ...options });
  if (!id) throw new Error("Job was not accepted by the queue");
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
  if (!bossPromise) return;
  const pending = bossPromise;
  bossPromise = null;
  ensuredQueues.clear();
  try {
    const boss = await pending;
    await boss.stop({ graceful: true, timeout: 5_000 });
  } catch (err) {
    getLogger().warn({ err }, "pg-boss stop during shutdown failed");
  }
}
