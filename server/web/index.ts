// Startup commands preload this with node --import before the ESM graph loads.
// Keep the import for direct callers; a static import alone cannot instrument ESM.
import "./instrument.js";
import * as Sentry from "@sentry/node";
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { env } from "./config/env.js";
import { setRootLogger, getLogger } from "../shared/logger.js";
import { createApp } from "./app.js";
import { errorHandler } from "./middleware/error-handler.js";
import { stopWebBoss } from "./services/job-queue.js";
import { softDeadline } from "../shared/soft-deadline.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
setRootLogger("web");
const isDev = env.NODE_ENV !== "production";

// Shutdown budget: drain in-flight requests, then release the pg-boss pool + flush Sentry, each
// bounded; the sum stays under the hard exit so the sequence always finishes first.
const SHUTDOWN_DRAIN_MS = 5_000;
const SHUTDOWN_RELEASE_MS = 4_000;
const SHUTDOWN_HARD_EXIT_MS = 10_000;

async function start() {
  const app = createApp();

  if (isDev) {
    const { createServer } = await import("vite");
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "../../dist");
    app.use(express.static(distPath));
    app.get("/{*splat}", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  // Error handling is registered LAST, after the static/SPA handlers. Express
  // only walks middleware registered after the one that failed, so handlers
  // installed before `express.static` / the SPA fallback never saw errors those
  // raised (a failed sendFile used to fall through to Express's default HTML
  // error page, bypassing both Sentry and our JSON shape).
  //
  // Sentry first: it captures and then falls through to our handler, which owns
  // the response body. Sentry 11 deprecates this because its Express
  // instrumentation captures errors itself — but that hook does not attach under
  // the `tsx` loader (npm run dev), so keep the middleware as the fallback. It
  // skips errors the instrumentation already captured, so nothing is reported
  // twice. Revisit when upgrading to Sentry 12, which removes it.
  // eslint-disable-next-line @typescript-eslint/no-deprecated
  Sentry.setupExpressErrorHandler(app);
  app.use(errorHandler);

  const server = app.listen(env.PORT, () => {
    getLogger().info({ port: env.PORT, mode: isDev ? "dev" : "prod" }, "web server listening");
  });

  // Graceful shutdown
  const shutdown = async (signal: string) => {
    getLogger().info({ signal }, "shutting down gracefully");
    const closeServer = new Promise<void>((resolve) => {
      server.close(() => { resolve(); });
    });
    setTimeout(() => { process.exit(1); }, SHUTDOWN_HARD_EXIT_MS);
    // Drain in-flight HTTP requests first (they may still enqueue on the shared
    // pg-boss pool). On Node ≥ 19 server.close() also destroys idle keep-alive
    // sockets, so this normally resolves in milliseconds; the 5 s cap only
    // bites with a genuinely in-flight request. THEN release the pool's
    // Postgres connections so a redeploy doesn't stack old + new replicas
    // against the session pooler, and flush buffered Sentry events — also
    // bounded, so the whole sequence always finishes before the hard exit.
    await softDeadline(closeServer, SHUTDOWN_DRAIN_MS);
    await softDeadline(Promise.all([stopWebBoss(), Sentry.flush(2000)]), SHUTDOWN_RELEASE_MS);
    process.exit(0);
  };

  process.on("SIGTERM", () => { void shutdown("SIGTERM"); });
  process.on("SIGINT", () => { void shutdown("SIGINT"); });
}

start().catch((err: unknown) => { getLogger().fatal({ err }, "web server failed to start"); process.exit(1); });
