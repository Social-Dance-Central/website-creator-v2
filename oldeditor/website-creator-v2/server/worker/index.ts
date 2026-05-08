import { workerEnvSchema } from "../shared/env.js";

console.log("[worker] Starting worker service...");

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

    // Register job handlers
    await boss.work(
      "generate-export",
      // eslint-disable-next-line @typescript-eslint/require-await
      async (jobs) => {
        for (const job of jobs) {
          const data = job.data as { jobId: string };
          console.log(`[worker] Processing export job: ${data.jobId}`);

          // Stub: actual generation + push will be implemented in Phase 9
          console.log(`[worker] Job ${data.jobId} completed (stub)`);
        }
      },
    );

    console.log("[worker] Listening for jobs: generate-export");

    // Graceful shutdown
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
