// Startup commands preload this with node --import before the ESM graph loads.
// Keep the import for direct callers; a static import alone cannot instrument ESM.
import "./instrument.js";
import * as Sentry from "@sentry/node";
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import helmet from "helmet";
import cors from "cors";
import { env } from "./config/env.js";
import { setRootLogger, getLogger } from "../shared/logger.js";
import { buildAllowedOrigins } from "./config/cors-origins.js";
import { enforceCloudflareOrigin } from "./middleware/cloudflare-origin.js";
import { requestId } from "./middleware/request-id.js";
import { requestContext } from "./middleware/request-context.js";
import { requestLogger } from "./middleware/request-logger.js";
import { globalLimiter } from "./middleware/rate-limit.js";
import { errorHandler } from "./middleware/error-handler.js";
import { healthRoutes } from "./routes/health.js";
import { exportRoutes } from "./routes/exports.js";
import { formRoutes } from "./routes/forms.js";
import { mediaRoutes } from "./routes/media.js";
import { githubRoutes } from "./routes/github.js";
import { stopWebBoss } from "./services/job-queue.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
setRootLogger("web");
const app = express();
const isDev = env.NODE_ENV !== "production";

// Security headers.
// CSP is intentionally disabled: site owners paste arbitrary third-party embeds
// (Billetweb, TicketTailor, Trustindex, maps, etc.) into Script/Shortcode/HTML-Block
// sections and can already execute arbitrary JS there, so a host allow-list only
// broke legitimate widgets. Other helmet protections (HSTS, frameguard, …) stay on.
app.use(helmet({
  contentSecurityPolicy: false,
  strictTransportSecurity: { maxAge: 31536000, includeSubDomains: true },
}));

// Core middleware
app.use(requestId);
app.use(requestContext); // bind a requestId-scoped logger for the rest of the chain
app.use(requestLogger); // one structured access-log line per request

// Cloudflare origin enforcement: once CLOUDFLARE_ORIGIN_SECRET is set, reject
// direct Railway-origin requests before CORS can answer a preflight and before
// body parsing. This also makes CF-Connecting-IP safe for the rate limiters.
app.use(enforceCloudflareOrigin);

// CORS
app.use(cors({ origin: isDev ? true : buildAllowedOrigins(env) }));

// Health checks must remain available even when a client's API quota is spent,
// so mount them before the limiter.
app.use("/api/v1", healthRoutes);
// Mount the global limiter once: placing it before each router would charge a
// single fallthrough request repeatedly. Static assets are outside this quota.
app.use("/api/v1", globalLimiter);
app.use(express.json({ limit: "10mb" }));

// API routes
app.use("/api/v1", formRoutes);
app.use("/api/v1", exportRoutes);
app.use("/api/v1", mediaRoutes);
app.use("/api/v1", githubRoutes);

// Capture unhandled route errors in Sentry (no-op without a DSN). Must sit after
// all routes and before our JSON error handler; it captures then falls through.
Sentry.setupExpressErrorHandler(app);

// Error handler (must be last before static/SPA)
app.use(errorHandler);

async function start() {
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

  const server = app.listen(env.PORT, () => {
    getLogger().info({ port: env.PORT, mode: isDev ? "dev" : "prod" }, "web server listening");
  });

  // Graceful shutdown
  const shutdown = async (signal: string) => {
    getLogger().info({ signal }, "shutting down gracefully");
    const closeServer = new Promise<void>((resolve) => {
      server.close(() => { resolve(); });
    });
    setTimeout(() => { process.exit(1); }, 10_000);
    // Drain in-flight HTTP requests first (they may still enqueue on the shared
    // pg-boss pool). On Node ≥ 19 server.close() also destroys idle keep-alive
    // sockets, so this normally resolves in milliseconds; the 5 s cap only
    // bites with a genuinely in-flight request. THEN release the pool's
    // Postgres connections so a redeploy doesn't stack old + new replicas
    // against the session pooler, and flush buffered Sentry events — also
    // bounded, so the whole sequence always finishes before the hard exit.
    await Promise.race([
      closeServer,
      new Promise<void>((resolve) => { setTimeout(resolve, 5_000); }),
    ]);
    await Promise.race([
      Promise.all([stopWebBoss(), Sentry.flush(2000)]),
      new Promise<void>((resolve) => { setTimeout(resolve, 4_000); }),
    ]);
    process.exit(0);
  };

  process.on("SIGTERM", () => { void shutdown("SIGTERM"); });
  process.on("SIGINT", () => { void shutdown("SIGINT"); });
}

start().catch((err: unknown) => { getLogger().fatal({ err }, "web server failed to start"); process.exit(1); });
