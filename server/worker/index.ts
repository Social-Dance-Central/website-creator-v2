import { DEAD_LETTER_QUEUE, QUEUES, jobInserts, queueRowPolicy, deadLetterQueueRowPolicy, type QueueName } from "../shared/queue-policy.js";
import { z } from "zod";
import { authorizeMediaJob, type MediaJob } from "./services/media-job-access.js";
// Startup commands preload this with node --import before the ESM graph loads.
// Keep the import for direct callers; a static import alone cannot instrument ESM.
import "./instrument.js";
import * as Sentry from "@sentry/node";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { workerEnvSchema } from "../shared/env.js";
import { setRootLogger, getLogger, runWithLogger } from "../shared/logger.js";
import { connectWithRetry, createTransientErrorRateLimiter, isTransientDbError, releasePgBoss } from "../shared/pg-boss-lifecycle.js";
import { isNonRetryableJobError } from "../shared/job-errors.js";
import { softDeadline } from "../shared/soft-deadline.js";
// Job handlers are imported lazily inside startWorker() (the env-valid branch).
// They transitively load config/env.js, which THROWS on invalid env — importing
// them statically would crash the process before the stub-mode fallback below
// can run, defeating it. Type-only import is erased and does not trigger that.
import type { ExportFile } from "./services/github-push.js";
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
 * Every job queue this worker drains. Created (idempotently) before any work()
 * call, always AFTER {@link DEAD_LETTER_QUEUE}: each of these names it as its
 * dead letter, and the job table carries an FK onto `queue(name)`
 * (plans.js `createQueueForeignKeyJobDeadLetter`).
 */
const WORKER_QUEUES: readonly QueueName[] = [
  QUEUES.generateExport,
  QUEUES.pushToGitHub,
  QUEUES.transcodeVideo,
  QUEUES.generateImageVariants,
];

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
//
// Reads process.env directly (PORT is also declared on workerEnvSchema below,
// purely to document + validate it) because this runs before that schema is
// parsed — see the "Started before env validation" note above.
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
  const missing = Object.keys(z.flattenError(envResult.error).fieldErrors);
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

  // A lone transient pg-boss error (e.g. the maintenance sweep failing to check
  // out one of the 2 pool clients within connectionTimeoutMillis when the
  // session pooler is momentarily saturated) is self-recovering noise — pg-boss
  // retries on its next poll/sweep. We log it at warn + a Sentry breadcrumb but
  // only escalate to captureException when such errors become SUSTAINED, so a
  // genuine pooler-exhaustion regression still pages while the routine blip
  // stops flooding Sentry. Shared across reconnects (module-scope).
  const transientPgBossErrors = createTransientErrorRateLimiter();

  // Set by startWorker once handlers are registered. When transient DB errors go
  // SUSTAINED (the DB is down/recovering, not a lone pooler blip), this stops
  // every poller for a cooldown so the worker's 1–2s-per-poller fetch queries
  // stop hammering the recovering pooler (the "connection storm"). Undefined
  // until registration completes — errors before that are absorbed by
  // connectWithRetry's startup backoff instead.
  let onSustainedTransientErrors: (() => void) | undefined;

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
      // sends (pg-boss plans.js `insertJob`), so they never reached the
      // generate-export jobs the WEB service sends — while quietly capping any
      // future worker-side send at a 10-minute expiry. The real policy lives on
      // the queue rows and in the send options (server/shared/queue-policy.ts).
      archiveCompletedAfterSeconds: 86400,
      // Run pg-boss's supervise/maintenance sweep every 10 min instead of the
      // 120 s default: 5× fewer checkouts on the 2-client pool, so far less
      // chance a sweep collides with a transient pooler blip. This changes the
      // CADENCE at which expire/archive/drop run — the retention WINDOWS are
      // still governed by archiveCompletedAfterSeconds + the queue policy
      // (server/shared/queue-policy.ts), but enforcement is now coarser: a
      // silently-dead active job is expired/requeued on ≤10 min granularity
      // instead of ≤2 min (worst-case recovery ~25 min vs ~17 min at the
      // default 15-min expireInSeconds). Acceptable for export/publish/
      // transcode jobs; revisit if a queue needs tighter stuck-job recovery.
      maintenanceIntervalSeconds: 600,
    };
    const boss = new PgBossCtor(options);
    boss.on("error", (error) => {
      if (isTransientDbError(error)) {
        const detail =
          error instanceof Error ? error.message
          : typeof error === "string" ? error
          : "non-Error pg-boss error";
        Sentry.addBreadcrumb({
          category: "pg-boss",
          level: "warning",
          message: "transient pg-boss error",
          data: { message: detail },
        });
        const { escalate, count } = transientPgBossErrors.record();
        if (escalate) {
          getLogger().error({ err: error, count }, "pg-boss transient errors sustained — escalating");
          Sentry.captureException(error, { tags: { source: "pg-boss", transient: "sustained" } });
          // Sustained transient errors mean the DB/pooler is down, not a blip:
          // back off polling so we stop hammering it while it recovers.
          onSustainedTransientErrors?.();
        } else {
          getLogger().warn({ err: error }, "transient pg-boss error (self-recovering)");
        }
        return;
      }
      getLogger().error({ err: error }, "pg-boss error");
      Sentry.captureException(error, { tags: { source: "pg-boss" } });
    });
    return boss;
  }

  /**
   * Create `queue` if needed and make sure its ROW carries this app's policy.
   *
   * BOTH calls are required: `create_queue` inserts `ON CONFLICT DO NOTHING`
   * and RETURNs early when the queue already exists (plans.js
   * `createQueueFunction`), so on any pre-existing deployment only
   * `updateQueue` actually migrates the policy onto the row. Both are
   * idempotent, so this runs on every boot. `updateQueue` must be passed the
   * FULL policy: manager.js defaults `policy` to "standard" when it is absent
   * and the SQL COALESCEs a non-null value in, which would silently reset an
   * existing queue's policy.
   */
  async function applyQueuePolicy(boss: PgBoss, queue: QueueName): Promise<void> {
    const policy = queueRowPolicy(queue);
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
      // The dead-letter sink is an FK target for every job queue's policy, so
      // it must exist first. The worker also work()s it, so give it an EXPLICIT
      // policy (both calls, like applyQueuePolicy) instead of inheriting pg-boss's
      // default retryLimit of 2 — see deadLetterQueueRowPolicy.
      const deadLetterPolicy = deadLetterQueueRowPolicy();
      await boss.createQueue(DEAD_LETTER_QUEUE, deadLetterPolicy);
      await boss.updateQueue(DEAD_LETTER_QUEUE, deadLetterPolicy);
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

    // Every work() registration in one place so the circuit breaker below can
    // re-run it after a pause. Re-invoking boss.work() after boss.offWork()
    // creates fresh subscriptions (pg-boss v10), so this is safe to call again.
    const registerWorkers = async (): Promise<void> => {
      const { updateJobStatus } = await import("./services/job-status.js");
      await boss.work(DEAD_LETTER_QUEUE, async (jobs) => {
        for (const job of jobs) {
          const data = job.data as { jobId?: string };
          const error = new Error("Background job exhausted retries");
          getLogger().error({ jobId: data.jobId, queueJobId: job.id }, error.message);
          // Tag with the originating jobId (not just the dead-letter queue) and
          // attach the dead-lettered payload + queue-job id as extra, so this
          // generic capture links directly to the export_jobs row / the real
          // per-queue failure event (e.g. the "get_full_page_service failed …"
          // generate-export issue) instead of requiring a manual cross-reference.
          Sentry.captureException(error, {
            tags: { queue: DEAD_LETTER_QUEUE, jobId: data.jobId },
            extra: { queueJobId: job.id, deadLetterData: job.data },
          });
          if (data.jobId) {
            try {
              await updateJobStatus(data.jobId, "failed", { error: "Publishing failed after automatic retries. Please retry publishing." });
            } catch (statusErr) {
              // updateJobStatus RE-THROWS on a Supabase error. Do NOT let that
              // propagate: pg-boss would re-run this dead-letter job and re-fire
              // the generic capture above, while the export job stays stuck
              // non-terminal. Report it under a DISTINCT tag so a persistent
              // dead-letter write failure is diagnosable, then swallow.
              getLogger().error(
                { jobId: data.jobId, queueJobId: job.id, err: statusErr },
                "dead-letter status update failed — export job left non-terminal",
              );
              Sentry.captureException(statusErr, {
                tags: { queue: DEAD_LETTER_QUEUE, source: "dead-letter-status-update-failed" },
              });
            }
          }
        }
      });
      // Register job handlers
      await boss.work(
        QUEUES.generateExport,
        // Poll faster than pg-boss's 2s default. Publish is user-initiated and
        // low-volume, so a tighter interval cuts enqueue→start latency with no
        // meaningful extra pooler load. Push now runs INLINE inside this job (see
        // generate-export.ts) rather than as a second queued hand-off, so this is
        // the only publish poll on the critical path.
        { pollingIntervalSeconds: 1 },
        async (jobs) => {
          for (const job of jobs) {
            const data = job.data as { jobId: string };
            await runWithLogger({ jobId: data.jobId, queue: QUEUES.generateExport }, async () => {
              getLogger().info("processing generate-export job");
              try {
                await handleGenerateExport(data.jobId, {
                  // Publish-time variant self-heal (services/variant-self-heal.ts).
                  enqueueImageVariants: async (variantJobs) => {
                    await boss.insert(jobInserts(QUEUES.generateImageVariants, variantJobs));
                  },
                });
              } catch (err) {
                getLogger().error({ err }, "generate-export job failed");
                Sentry.captureException(err, { tags: { job: QUEUES.generateExport, jobId: data.jobId } });
                // Permanent failures (authz denied, page/job gone, repo not
                // configured, generation error) already wrote status = failed
                // and complete here without burning retries; everything else
                // rethrows so pg-boss applies queuePolicy (retry → dead-letter).
                if (isNonRetryableJobError(err)) return;
                throw err;
              }
            });
          }
        },
      );

      // DRAIN-ONLY: generate-export now pushes inline, so nothing enqueues this
      // queue anymore. The worker keeps consuming it so any push-to-github jobs
      // still queued across a deploy (enqueued by the previous generate-export)
      // finish via the old R2-artifact path. Safe to remove once no such jobs
      // can remain in the queue.
      await boss.work(
        QUEUES.pushToGitHub,
        async (jobs) => {
          for (const job of jobs) {
            const data = job.data as { jobId: string; targetRepo: string; files?: ExportFile[]; artifactKey?: string };
            await runWithLogger({ jobId: data.jobId, queue: QUEUES.pushToGitHub }, async () => {
              getLogger().info({ targetRepo: data.targetRepo }, "processing push-to-github job");
              try {
                await handlePushToGitHub(data.jobId, data.targetRepo, data.artifactKey ?? data.files ?? []);
              } catch (err) {
                getLogger().error({ err }, "push-to-github job failed");
                Sentry.captureException(err, { tags: { job: QUEUES.pushToGitHub, jobId: data.jobId } });
                // Same failure semantics as generate-export above.
                if (isNonRetryableJobError(err)) return;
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
            const data = job.data as MediaJob;
            if (!await authorizeMediaJob(data)) continue;
            await runWithLogger({ jobId: data.key, queue: QUEUES.transcodeVideo }, async () => {
              getLogger().info({ key: data.key }, "processing transcode-video job");
              try {
                await handleTranscodeVideo(data.key);
              } catch (err) {
                // Permanent failures (corrupt/undecodable upload) already logged a
                // warning and can never succeed on retry — complete the job here
                // without burning the retry budget, dead-lettering, or paging
                // Sentry for what is really bad user input.
                if (isNonRetryableJobError(err)) return;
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
      // holds a full-resolution image in memory while encoding ~14 lossy variants
      // (up to 16 when a logo's near-lossless pair is requested).
      const variantConcurrency = Math.min(
        16,
        Math.max(1, Number(env.VARIANT_WORKER_CONCURRENCY ?? "1") || 1),
      );
      for (let i = 0; i < variantConcurrency; i++) {
        await boss.work(
          QUEUES.generateImageVariants,
          async (jobs) => {
            for (const job of jobs) {
              const data = job.data as MediaJob;
              if (!await authorizeMediaJob(data)) continue;
              await runWithLogger({ jobId: data.key, queue: QUEUES.generateImageVariants }, async () => {
                getLogger().info({ key: data.key }, "processing generate-image-variants job");
                try {
                  await handleGenerateImageVariants(data.key, {
                    nearLossless: data.nearLossless === true,
                    purgeCdn: data.purgeCdn === true,
                  });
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
    };

    try {
      await registerWorkers();
    } catch (err) {
      // A half-registered worker must not keep its pool open while the
      // process exits — release before the outer catch reports + exits.
      notReadyStatus = { status: "startup-failed" };
      await releasePgBoss(boss, logRelease);
      throw err;
    }

    // Circuit breaker for a DB outage. When transient DB errors go SUSTAINED
    // (boss.on("error") escalation above), stop every poller for a cooldown then
    // re-register — turning a continuous 1–2s-per-poller connection storm against
    // the recovering pooler into a brief-poll / long-pause cycle. It is
    // self-healing: if the DB is still down after the pause, the fresh pollers
    // re-escalate and pause again. workerReady is deliberately left true — a 503
    // here would make the platform RESTART the replica, which reopens all
    // connections at once (the very storm we are damping). Re-entry is guarded by
    // workPaused, and the 30s pause comfortably outlasts offWork's async drain so
    // re-registration never stacks duplicate workers.
    const CIRCUIT_PAUSE_MS = 30_000;
    let workPaused = false;
    onSustainedTransientErrors = () => {
      if (workPaused) return;
      workPaused = true;
      getLogger().warn(
        { pauseMs: CIRCUIT_PAUSE_MS },
        "sustained DB errors — pausing job polling to let the database recover",
      );
      void (async () => {
        try {
          await Promise.allSettled(
            [DEAD_LETTER_QUEUE, ...WORKER_QUEUES].map((q) => boss.offWork(q)),
          );
        } catch (err) {
          getLogger().warn({ err }, "offWork during DB-error pause failed — continuing");
        }
        const timer = setTimeout(() => {
          void (async () => {
            try {
              await registerWorkers();
              getLogger().info("resumed job polling after DB-error pause");
            } catch (err) {
              getLogger().error({ err }, "failed to resume job polling after pause");
              Sentry.captureException(err, { tags: { source: "worker-resume" } });
            } finally {
              // Always clear the gate: even if resume failed, the next sustained
              // burst must be able to pause again rather than wedge open.
              workPaused = false;
            }
          })();
        }, CIRCUIT_PAUSE_MS);
        timer.unref();
      })();
    };

    getLogger().info(
      { queues: WORKER_QUEUES },
      "listening for jobs",
    );

    // Fully wired up: pg-boss connected and every handler registered. Flip the
    // healthcheck to 200 — only now can this replica actually drain the queue.
    workerReady = true;

    // Startup memory-tuning snapshot. MALLOC_ARENA_MAX / LD_PRELOAD / MALLOC_CONF
    // are set inline on the `start:worker` npm script (NOT Railway env vars), so
    // this is the reliable way to confirm they reached the node process —
    // `railway run ... printenv` would not show them. `jemallocActive` reads
    // /proc/self/maps for a DEFINITIVE check that the LD_PRELOAD actually loaded
    // (a bad path makes ld.so warn and silently fall back to glibc, so echoing
    // the env var alone would lie). Also surfaces the other RSS-relevant knobs.
    let jemallocActive = false;
    try {
      jemallocActive = readFileSync("/proc/self/maps", "utf8").includes("libjemalloc");
    } catch {
      // Non-Linux / no procfs (e.g. local macOS) — leave false.
    }
    getLogger().info(
      {
        jemallocActive,
        ldPreload: process.env.LD_PRELOAD ?? "(none)",
        mallocConf: process.env.MALLOC_CONF ?? "(default)",
        mallocArenaMax: process.env.MALLOC_ARENA_MAX ?? "(unset)",
        uvThreadpoolSize: process.env.UV_THREADPOOL_SIZE ?? "(default)",
        variantWorkerConcurrency: env.VARIANT_WORKER_CONCURRENCY ?? "1",
      },
      "worker memory tuning",
    );

    // Optional RSS heartbeat for validating the MALLOC_ARENA_MAX fix: set
    // WORKER_MEM_HEARTBEAT_MS (a real Railway env var, so it toggles without a
    // code change) to log process memory every N ms. Off by default. Used to
    // watch RSS climb during an image-variant burst and — the actual proof —
    // fall back toward baseline once the worker goes idle, WITHOUT a restart.
    const heartbeatMs = Number(process.env.WORKER_MEM_HEARTBEAT_MS);
    if (Number.isFinite(heartbeatMs) && heartbeatMs >= 1000) {
      const toMb = (bytes: number) => Math.round(bytes / 1024 / 1024);
      const heartbeat = setInterval(() => {
        const m = process.memoryUsage();
        getLogger().info(
          {
            rssMb: toMb(m.rss),
            heapUsedMb: toMb(m.heapUsed),
            externalMb: toMb(m.external),
            arrayBuffersMb: toMb(m.arrayBuffers),
          },
          "worker memory heartbeat",
        );
      }, heartbeatMs);
      // Never let the heartbeat keep the process alive during graceful shutdown.
      heartbeat.unref();
      getLogger().info({ heartbeatMs }, "worker memory heartbeat enabled");
    }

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
      await softDeadline(boss.stop({ graceful: true, timeout: SHUTDOWN_GRACE_MS }), SHUTDOWN_DEADLINE_MS, () => {
        getLogger().warn({ ms: SHUTDOWN_DEADLINE_MS }, "pg-boss stop did not settle — exiting anyway");
      });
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
