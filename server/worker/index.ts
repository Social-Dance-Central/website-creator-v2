import { createServer } from "node:http";
import { workerEnvSchema } from "../shared/env.js";
// Job handlers are imported lazily inside startWorker() (the env-valid branch).
// They transitively load config/env.js, which THROWS on invalid env — importing
// them statically would crash the process before the stub-mode fallback below
// can run, defeating it. Type-only import is erased and does not trigger that.
import type { ExportFile } from "./services/github-push.js";

console.log("[worker] Starting worker service...");

// Liveness HTTP server so platform healthchecks (Railway /api/v1/health) pass —
// the worker has no other HTTP surface. Started before env validation so it
// stays healthy even in stub mode (the deploy shouldn't be recycled just
// because worker env is incomplete; the logs explain what's missing). Binds the
// platform-provided PORT; if that port is already taken (e.g. single-container
// start:all where the web server owns it), log and continue without it.
function startHealthServer(): void {
  const port = Number(process.env.PORT ?? 8080);
  const server = createServer((req, res) => {
    if (req.url === "/api/v1/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ status: "ok", service: "worker" }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  server.on("error", (err: NodeJS.ErrnoException) => {
    console.warn(`[worker] Health server could not bind :${String(port)} (${err.code ?? err.message}) — continuing without it`);
  });
  server.listen(port, () => {
    console.log(`[worker] Health server listening on :${String(port)} (/api/v1/health)`);
  });
}

startHealthServer();

// Validate env — in dev, DATABASE_URL may not be set
const envResult = workerEnvSchema.safeParse(process.env);

if (!envResult.success) {
  console.warn("[worker] Environment validation failed — worker features disabled");
  console.warn("[worker] Missing:", Object.keys(envResult.error.flatten().fieldErrors).join(", "));
  console.log("[worker] Worker running in stub mode (no job processing)");

  // Keep process alive for dev
  setInterval(() => {}, 60_000);
} else {
  const env = envResult.data;

  async function startWorker() {
    const PgBoss = (await import("pg-boss")).default;
    const { handleGenerateExport } = await import("./jobs/generate-export.js");
    const { handlePushToGitHub } = await import("./jobs/push-to-github.js");
    const { updateJobStatus } = await import("./services/job-status.js");
    const { runJobWithRetry } = await import("./services/job-runner.js");
    const { reconcileStuckJobs } = await import("./services/reconcile-stuck-jobs.js");

    // Mark the job failed on the final attempt only (see job-runner).
    const markFailed = (jobId: string, error: string) =>
      updateJobStatus(jobId, "failed", { error });

    const boss = new PgBoss({
      connectionString: env.DATABASE_URL,
      retryLimit: 3,
      retryDelay: 30,
      expireInSeconds: 600,
      archiveCompletedAfterSeconds: 86400,
    });

    boss.on("error", (error) => {
      console.error("[worker] pg-boss error:", error);
    });

    await boss.start();
    console.log("[worker] pg-boss connected and started");

    // pg-boss v10 requires queues to exist before work()/send() — they are no
    // longer auto-created. createQueue is idempotent.
    await boss.createQueue("generate-export");
    await boss.createQueue("push-to-github");
    await boss.createQueue("reconcile-stuck-jobs");

    // Register job handlers. includeMetadata exposes retryCount/retryLimit so
    // the runner can mark the row failed only on the final attempt. Errors are
    // re-thrown (by the runner) so pg-boss's retryLimit actually fires.
    await boss.work(
      "generate-export",
      { includeMetadata: true },
      async (jobs) => {
        for (const job of jobs) {
          const data = job.data as { jobId: string };
          console.log(`[worker] Processing generate-export job: ${data.jobId}`);
          await runJobWithRetry(
            { data, retryCount: job.retryCount, retryLimit: job.retryLimit },
            (d) => handleGenerateExport(d.jobId),
            markFailed,
          );
        }
      },
    );

    await boss.work(
      "push-to-github",
      { includeMetadata: true },
      async (jobs) => {
        for (const job of jobs) {
          const data = job.data as { jobId: string; targetRepo: string; files: ExportFile[] };
          console.log(`[worker] Processing push-to-github job: ${data.jobId}`);
          await runJobWithRetry(
            { data, retryCount: job.retryCount, retryLimit: job.retryLimit },
            async (d) => { await handlePushToGitHub(d.jobId, d.targetRepo, d.files); },
            markFailed,
          );
        }
      },
    );

    // Periodic reconciler: fail jobs stranded non-terminal past the timeout
    // (worker died mid-job, lost pg-boss job, or the generated→push wedge).
    await boss.work("reconcile-stuck-jobs", async () => {
      await reconcileStuckJobs();
    });
    await boss.schedule("reconcile-stuck-jobs", "*/5 * * * *");

    console.log("[worker] Listening for jobs: generate-export, push-to-github; reconciler every 5m");

    // Graceful shutdown — wait for in-flight jobs
    const shutdown = async (signal: string) => {
      console.log(`[worker] ${signal} received, shutting down gracefully`);
      await boss.stop({ graceful: true, timeout: 10_000 });
      process.exit(0);
    };

    process.on("SIGTERM", () => { void shutdown("SIGTERM"); });
    process.on("SIGINT", () => { void shutdown("SIGINT"); });
  }

  startWorker().catch((err: unknown) => {
    console.error("[worker] Failed to start:", err);
    process.exit(1);
  });
}
