// Startup commands preload this with node --import before the ESM graph loads.
// Keep the import for direct callers; a static import alone cannot instrument ESM.
import "./instrument.js";
import * as Sentry from "@sentry/node";
import { createServer } from "node:http";
import { queuePolicy, DEAD_LETTER_QUEUE } from "../shared/queue-policy.js";
import { workerEnvSchema } from "../shared/env.js";
import { setRootLogger, getLogger, runWithLogger } from "../shared/logger.js";
// Job handlers are imported lazily inside startWorker() (the env-valid branch).
// They transitively load config/env.js, which THROWS on invalid env — importing
// them statically would crash the process before the stub-mode fallback below
// can run, defeating it. Type-only import is erased and does not trigger that.
import type { MediaJob } from "./services/media-job-access.js";
import type { ExportFile } from "./services/github-push.js";

setRootLogger("worker");
getLogger().info("starting worker service");

/**
 * Per-replica cap on pg-boss's raw Postgres pool. See the note at the `new
 * PgBoss` call below for the pooler-budget rationale. Keep (this × numReplicas)
 * + the web pool under the Supabase session pooler's client cap.
 */
const WORKER_DB_POOL_MAX = 4;

// Readiness state for the healthcheck below. The worker is "ready" only once
// pg-boss is connected AND every job handler is registered — i.e. it can
// actually drain the queue. Anything short of that (still starting, or stub
// mode on incomplete env) must report NOT ready so the platform surfaces it.
let workerReady = false;
// Explains a non-ready health response (shown in the body + platform logs).
let notReadyStatus: { status: string; missing?: string[] } = { status: "starting" };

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

  async function startWorker() {
    const PgBoss = (await import("pg-boss")).default;
    const { handleGenerateExport } = await import("./jobs/generate-export.js");
    const { handlePushToGitHub } = await import("./jobs/push-to-github.js");
    const { handleTranscodeVideo } = await import("./jobs/transcode-video.js");
    const { authorizeMediaJob } = await import("./services/media-job-access.js");
    const { handleGenerateImageVariants } = await import("./jobs/generate-image-variants.js");

    const boss = new PgBoss({
      connectionString: env.DATABASE_URL,
      // Cap the raw Postgres pool. pg-boss is the ONLY thing opening PG sockets
      // (supabase-js is HTTP) and DATABASE_URL is the Supabase SESSION-mode
      // pooler, capped at a small client count (observed pool_size: 15 — see
      // docs/publish-export-pipeline.md). pg-boss's default max is 10, so 2
      // replicas alone (railway.worker.toml) would demand 20 > 15 and exhaust
      // the pooler ("max clients reached in session mode"). Budget: this max ×
      // numReplicas + the web pool (server/web/services/job-queue.ts) must stay
      // under the pooler cap. 4 × 2 replicas = 8, + web 3 = 11, leaving headroom.
      max: WORKER_DB_POOL_MAX,
      retryLimit: 3,
      retryDelay: 30,
      expireInSeconds: 600,
      archiveCompletedAfterSeconds: 86400,
    });

    boss.on("error", (error) => {
      getLogger().error({ err: error }, "pg-boss error");
      Sentry.captureException(error, { tags: { source: "pg-boss" } });
    });

    await boss.start();
    getLogger().info("pg-boss connected and started");

    // pg-boss v10 requires queues to exist before work()/send() — they are no
    // longer auto-created. createQueue is idempotent.
    await boss.createQueue(DEAD_LETTER_QUEUE);
    await boss.createQueue("generate-export");
    await boss.createQueue("push-to-github");
    await boss.createQueue("transcode-video");
    await boss.createQueue("generate-image-variants");

    const { updateJobStatus } = await import("./services/job-status.js");
    await boss.work(DEAD_LETTER_QUEUE, async (jobs) => {
      for (const job of jobs) {
        const data = job.data as { jobId?: string };
        const error = new Error("Background job exhausted retries");
        getLogger().error({ jobId: data.jobId, queueJobId: job.id }, error.message);
        Sentry.captureException(error, { tags: { queue: DEAD_LETTER_QUEUE } });
        if (data.jobId) await updateJobStatus(data.jobId, "failed", { error: "Publishing failed after automatic retries. Please retry publishing." });
      }
    });

    // Register job handlers
    await boss.work(
      "generate-export",
      async (jobs) => {
        for (const job of jobs) {
          const data = job.data as { jobId: string };
          await runWithLogger({ jobId: data.jobId, queue: "generate-export" }, async () => {
            getLogger().info("processing generate-export job");
            try {
              // Reuse THIS worker's already-open pg-boss pool to enqueue the
              // push-to-github hand-off, instead of the job opening a second pool
              // (of up to 10 connections) mid-run. The "push-to-github" queue is
              // already created above.
              await handleGenerateExport(data.jobId, (payload) =>
                boss.send("push-to-github", payload, queuePolicy("push-to-github")),
              );
            } catch (err) {
              getLogger().error({ err }, "generate-export job failed");
              Sentry.captureException(err, { tags: { job: "generate-export", jobId: data.jobId } });
              throw err;
            }
          });
        }
      },
    );

    await boss.work(
      "push-to-github",
      async (jobs) => {
        for (const job of jobs) {
          const data = job.data as { jobId: string; targetRepo: string; files?: ExportFile[]; artifactKey?: string };
          await runWithLogger({ jobId: data.jobId, queue: "push-to-github" }, async () => {
            getLogger().info({ targetRepo: data.targetRepo }, "processing push-to-github job");
            try {
              await handlePushToGitHub(data.jobId, data.targetRepo, data.artifactKey ?? data.files ?? []);
            } catch (err) {
              getLogger().error({ err }, "push-to-github job failed");
              Sentry.captureException(err, { tags: { job: "push-to-github", jobId: data.jobId } });
              throw err;
            }
          });
        }
      },
    );

    await boss.work(
      "transcode-video",
      async (jobs) => {
        for (const job of jobs) {
          const data = job.data as MediaJob;
          if (!await authorizeMediaJob(data)) continue;
          await runWithLogger({ jobId: data.key, queue: "transcode-video" }, async () => {
            getLogger().info({ key: data.key }, "processing transcode-video job");
            try {
              await handleTranscodeVideo(data.key);
            } catch (err) {
              getLogger().error({ err, key: data.key }, "transcode-video job failed");
              Sentry.captureException(err, { tags: { job: "transcode-video", key: data.key } });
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
        "generate-image-variants",
        async (jobs) => {
          for (const job of jobs) {
            const data = job.data as MediaJob;
          if (!await authorizeMediaJob(data)) continue;
            await runWithLogger({ jobId: data.key, queue: "generate-image-variants" }, async () => {
              getLogger().info({ key: data.key }, "processing generate-image-variants job");
              try {
                await handleGenerateImageVariants(data.key);
              } catch (err) {
                getLogger().error({ err, key: data.key }, "generate-image-variants job failed");
                Sentry.captureException(err, { tags: { job: "generate-image-variants", key: data.key } });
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

    getLogger().info(
      { queues: ["generate-export", "push-to-github", "transcode-video", "generate-image-variants"] },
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
      await boss.stop({ graceful: true, timeout: 10_000 });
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
