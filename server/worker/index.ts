// Startup commands preload this with node --import before the ESM graph loads.
// Keep the import for direct callers; a static import alone cannot instrument ESM.
import "./instrument.js";
import * as Sentry from "@sentry/node";
import { createServer } from "node:http";
import { workerEnvSchema } from "../shared/env.js";
import { setRootLogger, getLogger, runWithLogger } from "../shared/logger.js";
import { connectWithRetry, releasePgBoss } from "../shared/pg-boss-lifecycle.js";
import { QUEUES, type QueueName } from "../shared/queues.js";
// Job handlers are imported lazily inside startWorker() (the env-valid branch).
// They transitively load config/env.js, which THROWS on invalid env — importing
// them statically would crash the process before the stub-mode fallback below
// can run, defeating it. Type-only import is erased and does not trigger that.
import type { ExportFile } from "./services/github-push.js";
import type { JobAttempt } from "./services/job-status.js";
import type PgBoss from "pg-boss";

setRootLogger("worker");
getLogger().info("starting worker service");

/**
 * Per-replica cap on pg-boss's raw Postgres pool.
 *
 * pg-boss is the ONLY thing opening PG sockets (supabase-js is HTTP) and
 * DATABASE_URL is the Supabase SESSION-mode pooler, capped at a small client
 * count (observed pool_size: 15 — see docs/publish-export-pipeline.md).
 *
 * CONNECTION BUDGET must account for DEPLOY OVERLAP: Railway keeps the old
 * replicas running (and polling, so their sockets never go idle) until the new
 * ones pass /api/v1/health, which only turns 200 once pg-boss is connected. So
 * both generations hold pools at once:
 *
 *   2 × (WORKER_DB_POOL_MAX × worker numReplicas + WEB_DB_POOL_MAX × web numReplicas)
 *     + headroom (psql / one ad-hoc script)  ≤  pooler pool_size
 *   2 × (2 × 2 + 2 × 1) = 12 ≤ 15
 *
 * The previous 4-per-replica cap (4×2 old + 4×2 new + web 3 = 19) exhausted the
 * pooler on every worker deploy ("max clients reached in session mode"). Two is
 * plenty: handlers hold no client (they talk to Supabase over HTTP); only the
 * ms-fast fetch/complete/fail/send queries and the 120 s maintenance sweep use
 * the pool. Do not raise this, WEB_DB_POOL_MAX (server/web/services/
 * job-queue.ts) or numReplicas (railway.worker.toml) without re-running the sum.
 *
 * VARIANT_WORKER_CONCURRENCY adds one poller per unit against this SAME pool
 * (pollers share clients; checkouts just queue for milliseconds), so the
 * budget is unaffected — but at high values (≥ 8) many pollers can wait on two
 * clients during the 120 s maintenance sweep and trip the checkout timeout
 * below. Raise this cap (and re-run the sum) before going that high.
 */
const WORKER_DB_POOL_MAX = 2;
/** Bound pool checkout (queued or dialing) so a stalled pooler surfaces as an error, not a hang. */
const WORKER_DB_CONNECT_TIMEOUT_MS = 10_000;
/** Hand idle sockets back to the pooler promptly (pg default is also 10 s; pinned so it's explicit). */
const WORKER_DB_IDLE_TIMEOUT_MS = 10_000;
/**
 * Bound each query too — connectionTimeoutMillis only covers acquiring a
 * client. Without this a black-holed socket mid-fetch never returns its client
 * and permanently halves a 2-client pool. Sized above the maintenance sweep,
 * whose locked transactions self-cap at 30 s (pg-boss plans.locked), not at
 * the web's 10 s.
 */
const WORKER_DB_QUERY_TIMEOUT_MS = 60_000;
/** How long `boss.stop()` may drain in-flight jobs before it is abandoned. */
const SHUTDOWN_GRACE_MS = 10_000;
/**
 * Hard ceiling on the whole shutdown. Sits above SHUTDOWN_GRACE_MS so a healthy
 * graceful stop always wins the race, and below the platform's SIGKILL window.
 */
const SHUTDOWN_DEADLINE_MS = 15_000;

/**
 * Per-queue retry/expiry policy, applied to the QUEUE ROW rather than to this
 * instance's constructor config.
 *
 * VERIFIED pg-boss v10.4.2 behaviour (this is why the old constructor-level
 * `retryLimit`/`retryDelay`/`expireInSeconds` were wrong):
 *
 *  - node_modules/pg-boss/src/plans.js:804 resolves a new job's retry limit as
 *    `COALESCE(j.retry_limit, q.retry_limit, retry_limit_default, 2)` — job
 *    option, then the `queue` table row, then the SENDER's constructor default.
 *    Expiry is the same ladder (plans.js:795-799, defaulting to 15 minutes).
 *  - `retry_limit_default` / `expire_in_default` come from the sending
 *    instance's config (attorney.js:276-283 `applyRetryConfig`,
 *    attorney.js:252-274 `applyExpirationConfig`, threaded through
 *    manager.js:334-372 `createJob`). generate-export jobs are sent by the WEB
 *    service's PgBoss instance, which sets none of them — so the worker's
 *    constructor defaults never applied to the jobs that matter, and every
 *    generate-export job silently ran with pg-boss's built-in 2 retries and a
 *    15-minute expiry.
 *  - `boss.createQueue(name, options)` writes those values onto the queue row
 *    (manager.js:529-563), which every sender inherits. Its SQL is
 *    `INSERT ... ON CONFLICT DO NOTHING` and RETURNs early when the queue
 *    already exists (plans.js:224-264, `createQueueFunction`), so an EXISTING
 *    deployment keeps its old (null) policy — `updateQueue` (manager.js:570-597,
 *    plans.js:387-400, all COALESCE'd) must follow to migrate it.
 *    `applyQueuePolicy()` below does both.
 *  - The DLQ ordering below is load-bearing: `job.dead_letter` is a FOREIGN KEY
 *    onto `queue(name)` (plans.js:327-329, `createQueueForeignKeyJobDeadLetter`),
 *    so `generate-export-dlq` must exist before `generate-export` names it.
 *  - Pass `expireInSeconds`, never `expireInMinutes`: `checkQueueArgs`
 *    (attorney.js:36-44) → `applyExpirationConfig` (attorney.js:252-275) only
 *    writes the normalized value to `options.expireIn`, while `createQueue`
 *    destructures `options.expireInSeconds` (manager.js:538-545) — so an
 *    `expireInMinutes` here is silently dropped to a NULL queue row.
 */
interface WorkerQueuePolicy {
  retryLimit: number;
  retryDelay: number;
  expireInSeconds: number;
  deadLetter?: QueueName;
  policy?: "standard" | "short" | "singleton" | "stately";
}

/**
 * Every queue this worker drains, with the policy it must run under regardless
 * of who enqueued the job. Created (idempotently) before any work() call.
 */
const WORKER_QUEUE_POLICIES: Record<QueueName, WorkerQueuePolicy> = {
  // Generating a site is CPU/network bound but bounded: fetch page → render
  // scaffold → upload a few hundred small objects. 15 minutes is generous.
  [QUEUES.generateExport]: {
    retryLimit: 3,
    retryDelay: 30,
    expireInSeconds: 15 * 60,
    deadLetter: QUEUES.generateExportDlq,
  },
  // Worst case for one push (server/worker/services/github-push.ts): blobs go up
  // in batches of BLOB_CONCURRENCY=10 with BATCH_DELAY_MS=1500 between batches,
  // each request retries MAX_RETRIES=3 times with exponential backoff and a
  // per-request timeout, and the tree call adds TREE_MAX_RETRIES=3 attempts with
  // 5s/10s/20s waits. A large site (thousands of files, GitHub rate-limiting)
  // can legitimately run for well over 15 minutes, and pg-boss's default expiry
  // would re-activate the job mid-push. 40 minutes leaves real headroom.
  //
  // `policy: "short"` is what makes `singletonKey` mean anything: singleton_key
  // is inert under the default `standard` policy (the only unique indexes on it
  // are partial on policy, plans.js:335-348). `short` = at most one QUEUED job
  // per key, enforced at INSERT via ON CONFLICT DO NOTHING — so a retried
  // generate-export that re-enqueues the same push is deduped instead of
  // stacking a second push for the same export job. `singleton` (one ACTIVE job
  // per key) was rejected deliberately: it enforces at activation time via a
  // unique index, so a same-key job waiting behind a long push would make every
  // fetch raise a unique violation and head-of-line-block the whole queue.
  [QUEUES.pushToGitHub]: {
    retryLimit: 2,
    retryDelay: 60,
    expireInSeconds: 40 * 60,
    deadLetter: QUEUES.pushToGitHubDlq,
    policy: "short",
  },
  // ffmpeg transcode of one uploaded video.
  [QUEUES.transcodeVideo]: { retryLimit: 3, retryDelay: 60, expireInSeconds: 30 * 60 },
  // sharp re-encode of one image into ~12 WebP variants.
  [QUEUES.generateImageVariants]: { retryLimit: 3, retryDelay: 30, expireInSeconds: 10 * 60 },
  // Dead-letter sinks. Nothing works them; they exist so an exhausted job is
  // inspectable. They must exist BEFORE the queue that references them (pg-boss
  // asserts the dead-letter name and the job table carries an FK to it).
  [QUEUES.generateExportDlq]: { retryLimit: 0, retryDelay: 0, expireInSeconds: 15 * 60 },
  [QUEUES.pushToGitHubDlq]: { retryLimit: 0, retryDelay: 0, expireInSeconds: 40 * 60 },
};

/** Creation order: dead-letter queues first (they are FK targets). */
const WORKER_QUEUES: readonly QueueName[] = [
  QUEUES.generateExportDlq,
  QUEUES.pushToGitHubDlq,
  QUEUES.generateExport,
  QUEUES.pushToGitHub,
  QUEUES.transcodeVideo,
  QUEUES.generateImageVariants,
];

/**
 * Read pg-boss's attempt counters off a job. Requires `includeMetadata: true`
 * on the `work()` registration; absent (or on a hand-rolled test job) the
 * handler treats the attempt as final, i.e. the pre-existing behavior.
 */
function jobAttempt(job: unknown): JobAttempt | undefined {
  const { retryCount, retryLimit } = job as { retryCount?: unknown; retryLimit?: unknown };
  if (typeof retryCount !== "number" || typeof retryLimit !== "number") return undefined;
  return { retryCount, retryLimit };
}

// Readiness state for the healthcheck below. The worker is "ready" only once
// pg-boss is connected AND every job handler is registered — i.e. it can
// actually drain the queue. Anything short of that (still starting, or stub
// mode on incomplete env) must report NOT ready so the platform surfaces it.
let workerReady = false;
// Explains a non-ready health response (shown in the body + platform logs).
let notReadyStatus: {
  status: string;
  missing?: string[];
  /** Next connect attempt number while status is "connecting". */
  attempt?: number;
  retryInMs?: number;
} = { status: "starting" };

// Liveness/readiness HTTP server so platform healthchecks (Railway
// /api/v1/health) have a surface — the worker has no other HTTP endpoint.
// Started before env validation so it can hold the platform PORT and answer
// during startup and in stub mode. It reports 200 ONLY when workerReady is true;
// otherwise it returns 503. That is deliberate: a worker that can't process jobs
// (incomplete env → stub mode, or startup that never finished) previously stayed
// green here, so Railway marked the deploy healthy while the export queue stalled
// silently. Failing the healthcheck instead makes the stall loud (the deploy is
// marked unhealthy and the 503 body names what's missing). In dev (`dev:worker`)
// no healthcheck runs, so stub mode there is unaffected. If PORT is already taken
// (e.g. single-container start:all where the web server owns it), log and
// continue without it.
function startHealthServer(): void {
  const port = Number(process.env.PORT ?? 8080);
  const server = createServer((req, res) => {
    if (req.url === "/api/v1/health") {
      if (workerReady) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ status: "ok", service: "worker", ready: true }));
      } else {
        res.writeHead(503, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ service: "worker", ready: false, ...notReadyStatus }));
      }
      return;
    }
    res.writeHead(404);
    res.end();
  });
  server.on("error", (err: NodeJS.ErrnoException) => {
    getLogger().warn({ err, port }, "health server could not bind — continuing without it");
  });
  server.listen(port, () => {
    getLogger().info({ port }, "health server listening (/api/v1/health)");
  });
}

startHealthServer();

// Validate env — in dev, DATABASE_URL may not be set
const envResult = workerEnvSchema.safeParse(process.env);

if (!envResult.success) {
  const missing = Object.keys(envResult.error.flatten().fieldErrors);
  getLogger().warn(
    { missing },
    "environment validation failed — worker running in stub mode (no job processing)",
  );

  // Stay NOT ready: the healthcheck reports 503 with the missing keys so a
  // production deploy stuck in stub mode is surfaced instead of silently
  // stalling the queue. (In dev no healthcheck runs; this is just a keep-alive.)
  notReadyStatus = { status: "stub", missing };

  // Keep process alive for dev
  setInterval(() => {}, 60_000);
} else {
  const env = envResult.data;

  const logRelease = (err: unknown, msg: string) => { getLogger().warn({ err }, msg); };

  /**
   * Build a FRESH pg-boss instance. One instance owns one pg.Pool, and an
   * instance whose start() failed is unusable forever (pg-boss leaves it in a
   * permanent "starting" state and stop() becomes a no-op) — so every connect
   * attempt constructs a new one and releases the previous via releasePgBoss.
   */
  async function createBoss(): Promise<PgBoss> {
    const PgBossCtor = (await import("pg-boss")).default;
    // Plain const (not an inline literal): pg-boss forwards the whole object to
    // node-postgres, but its published types omit the pool timeout fields.
    const options = {
      connectionString: env.DATABASE_URL,
      // See the WORKER_DB_POOL_MAX doc comment for the connection budget.
      max: WORKER_DB_POOL_MAX,
      connectionTimeoutMillis: WORKER_DB_CONNECT_TIMEOUT_MS,
      idleTimeoutMillis: WORKER_DB_IDLE_TIMEOUT_MS,
      query_timeout: WORKER_DB_QUERY_TIMEOUT_MS,
      statement_timeout: WORKER_DB_QUERY_TIMEOUT_MS,
      // Sockets sit idle behind the pooler between polls; keepalive surfaces a
      // silently dropped connection instead of letting it wedge a client.
      keepAlive: true,
      // Distinguish worker vs web sessions in pg_stat_activity (default: "pgboss").
      application_name: "pgboss-worker",
      // No cron jobs are scheduled anywhere in this app; pg-boss's default
      // `schedule: true` would register an extra internal __pgboss__send-it
      // poller plus cron + clock-skew intervals on the same small pool.
      schedule: false,
      // NO retryLimit/retryDelay/expireInSeconds here on purpose: constructor
      // options are only the LOWEST-precedence default for jobs THIS instance
      // sends (plans.js:804), and the web service sends generate-export. The
      // real policy lives on the queue rows — see WORKER_QUEUE_POLICIES.
      archiveCompletedAfterSeconds: 86400,
    };
    const boss = new PgBossCtor(options);
    boss.on("error", (error) => {
      getLogger().error({ err: error }, "pg-boss error");
      Sentry.captureException(error, { tags: { source: "pg-boss" } });
    });
    return boss;
  }

  /**
   * Create `queue` if needed and make sure its row carries this app's policy.
   *
   * BOTH calls are required: `createQueue` inserts with ON CONFLICT DO NOTHING
   * and bails early when the queue already exists, so on any pre-existing
   * deployment only `updateQueue` actually migrates the policy onto the row.
   * Both are idempotent, so this runs on every boot.
   */
  async function applyQueuePolicy(boss: PgBoss, queue: QueueName): Promise<void> {
    const policy = { name: queue, ...WORKER_QUEUE_POLICIES[queue] };
    await boss.createQueue(queue, policy);
    await boss.updateQueue(queue, policy);
  }

  /**
   * One connect attempt: start pg-boss and make sure every queue exists
   * (pg-boss v10 no longer auto-creates them; createQueue is idempotent). On
   * ANY failure the instance's pool is released before the error propagates,
   * so a retry (or the final process.exit) never leaves sockets behind on the
   * session pooler.
   */
  async function connectBoss(): Promise<PgBoss> {
    const boss = await createBoss();
    try {
      await boss.start();
      for (const queue of WORKER_QUEUES) {
        await applyQueuePolicy(boss, queue);
      }
      return boss;
    } catch (err) {
      await releasePgBoss(boss, logRelease);
      throw err;
    }
  }

  async function startWorker() {
    const { handleGenerateExport } = await import("./jobs/generate-export.js");
    const { handlePushToGitHub } = await import("./jobs/push-to-github.js");
    const { handleTranscodeVideo } = await import("./jobs/transcode-video.js");
    const { handleGenerateImageVariants } = await import("./jobs/generate-image-variants.js");

    // Deploy overlap (old replicas still polling while this one boots) can hit
    // the pooler's client cap for a few seconds. That is transient: retry with
    // bounded backoff (< Railway's healthcheckTimeout) instead of exiting and
    // letting the platform crash-loop us — each restart used to open MORE
    // sessions before the old ones were reclaimed. Non-transient errors (bad
    // credentials, migration failure) still fail fast on the first attempt.
    const boss = await connectWithRetry({
      attempt: connectBoss,
      onRetry: ({ attempt, delayMs, err }) => {
        notReadyStatus = { status: "connecting", attempt: attempt + 1, retryInMs: delayMs };
        getLogger().warn(
          { err, attempt, delayMs },
          "pg-boss connect failed (transient) — retrying after backoff",
        );
      },
    });
    getLogger().info("pg-boss connected and started");

    try {
      // Register job handlers
      // `includeMetadata: true` is what puts retryCount/retryLimit on the job
      // object (plans.js:204-216 `allJobColumns`, selected at plans.js:539);
      // without it the handlers cannot tell a retry from the final attempt and
      // would write a terminal `failed` row on every attempt.
      await boss.work(
        QUEUES.generateExport,
        { includeMetadata: true },
        async (jobs) => {
          for (const job of jobs) {
            const data = job.data as { jobId: string };
            await runWithLogger({ jobId: data.jobId, queue: QUEUES.generateExport }, async () => {
              getLogger().info("processing generate-export job");
              try {
                // Reuse THIS worker's already-open pg-boss pool to enqueue the
                // push-to-github hand-off, instead of the job opening a second pool
                // (of up to 10 connections) mid-run. The "push-to-github" queue is
                // already created above.
                //
                // singletonKey + the queue's `short` policy dedupe the hand-off:
                // if this generate-export job is retried (or expires mid-run and
                // is re-activated), the second send collides with the still-queued
                // push and is dropped instead of racing it.
                await handleGenerateExport(
                  data.jobId,
                  (payload) =>
                    boss.send(QUEUES.pushToGitHub, payload, { singletonKey: data.jobId }),
                  jobAttempt(job),
                );
              } catch (err) {
                getLogger().error({ err }, "generate-export job failed");
                Sentry.captureException(err, { tags: { job: QUEUES.generateExport, jobId: data.jobId } });
                // Rethrow so pg-boss marks the job failed and applies the queue's
                // retry policy. Swallowing here reported success to pg-boss, so a
                // failed export was never retried and never dead-lettered.
                throw err;
              }
            });
          }
        },
      );

      await boss.work(
        QUEUES.pushToGitHub,
        { includeMetadata: true },
        async (jobs) => {
          for (const job of jobs) {
            const data = job.data as { jobId: string; targetRepo: string; files: ExportFile[] };
            await runWithLogger({ jobId: data.jobId, queue: QUEUES.pushToGitHub }, async () => {
              getLogger().info({ targetRepo: data.targetRepo }, "processing push-to-github job");
              try {
                await handlePushToGitHub(data.jobId, data.targetRepo, data.files, jobAttempt(job));
              } catch (err) {
                getLogger().error({ err }, "push-to-github job failed");
                Sentry.captureException(err, { tags: { job: QUEUES.pushToGitHub, jobId: data.jobId } });
                // Rethrow — see the generate-export handler above.
                throw err;
              }
            });
          }
        },
      );

      await boss.work(
        QUEUES.transcodeVideo,
        async (jobs) => {
          for (const job of jobs) {
            const data = job.data as { key: string };
            await runWithLogger({ jobId: data.key, queue: QUEUES.transcodeVideo }, async () => {
              getLogger().info({ key: data.key }, "processing transcode-video job");
              try {
                await handleTranscodeVideo(data.key);
              } catch (err) {
                getLogger().error({ err, key: data.key }, "transcode-video job failed");
                Sentry.captureException(err, { tags: { job: QUEUES.transcodeVideo, key: data.key } });
                // Rethrow so pg-boss marks the job failed and applies the retry
                // policy — a swallowed transient error (R2 hiccup, ffmpeg failure)
                // would otherwise permanently leave the unplayable original in place.
                throw err;
              }
            });
          }
        },
      );

      // Concurrency for the variant encoder: register N independent workers on the
      // same queue (pg-boss fetches with SKIP LOCKED, so they process distinct jobs
      // and each keeps proper per-job retry semantics). Tunable via
      // VARIANT_WORKER_CONCURRENCY (default 1); clamped to [1, 16] since each worker
      // holds a full-resolution image in memory while encoding ~12 WebP variants.
      const variantConcurrency = Math.min(
        16,
        Math.max(1, Number(process.env.VARIANT_WORKER_CONCURRENCY ?? "1") || 1),
      );
      for (let i = 0; i < variantConcurrency; i++) {
        await boss.work(
          QUEUES.generateImageVariants,
          async (jobs) => {
            for (const job of jobs) {
              const data = job.data as { key: string };
              await runWithLogger({ jobId: data.key, queue: QUEUES.generateImageVariants }, async () => {
                getLogger().info({ key: data.key }, "processing generate-image-variants job");
                try {
                  await handleGenerateImageVariants(data.key);
                } catch (err) {
                  getLogger().error({ err, key: data.key }, "generate-image-variants job failed");
                  Sentry.captureException(err, { tags: { job: QUEUES.generateImageVariants, key: data.key } });
                  // Rethrow so pg-boss marks the job failed and applies the retry
                  // policy — a swallowed transient error (R2 hiccup, sharp failure)
                  // would otherwise leave the image without its precomputed variants.
                  throw err;
                }
              });
            }
          },
        );
      }
      getLogger().info({ variantConcurrency }, "generate-image-variants concurrency set");
    } catch (err) {
      // A half-registered worker must not keep its pool open while the
      // process exits — release before the outer catch reports + exits.
      notReadyStatus = { status: "startup-failed" };
      await releasePgBoss(boss, logRelease);
      throw err;
    }

    getLogger().info(
      { queues: WORKER_QUEUES },
      "listening for jobs",
    );

    // Fully wired up: pg-boss connected and every handler registered. Flip the
    // healthcheck to 200 — only now can this replica actually drain the queue.
    workerReady = true;

    // Graceful shutdown — wait for in-flight jobs
    const shutdown = async (signal: string) => {
      getLogger().info({ signal }, "shutting down gracefully");
      // Fail the healthcheck immediately so the platform stops considering this
      // replica ready while it drains in-flight jobs.
      workerReady = false;
      notReadyStatus = { status: "shutting-down" };
      // pg-boss ignores its own `timeout` on some stop paths (see
      // server/shared/pg-boss-lifecycle.ts), and pool.end() waits for
      // checked-out clients — so a wedged in-flight query would hang the
      // process here until the platform SIGKILLs it. Race a hard deadline.
      await Promise.race([
        boss.stop({ graceful: true, timeout: SHUTDOWN_GRACE_MS }),
        new Promise<void>((resolve) => {
          const timer = setTimeout(() => {
            getLogger().warn({ ms: SHUTDOWN_DEADLINE_MS }, "pg-boss stop did not settle — exiting anyway");
            resolve();
          }, SHUTDOWN_DEADLINE_MS);
          timer.unref();
        }),
      ]);
      // Flush buffered Sentry events before exit (no-op without a DSN).
      await Sentry.flush(2000);
      process.exit(0);
    };

    process.on("SIGTERM", () => { void shutdown("SIGTERM"); });
    process.on("SIGINT", () => { void shutdown("SIGINT"); });
  }

  startWorker().catch((err: unknown) => {
    getLogger().fatal({ err }, "worker failed to start");
    Sentry.captureException(err, { tags: { source: "worker-startup" } });
    void Sentry.flush(2000).finally(() => { process.exit(1); });
  });
}
