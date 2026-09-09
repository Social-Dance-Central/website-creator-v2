// Must be first: initializes Sentry before express/http are imported so
// @sentry/node v9 can auto-instrument them. No-ops without SENTRY_DSN.
import "./instrument.js";
import * as Sentry from "@sentry/node";
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import helmet from "helmet";
import cors from "cors";
import { env } from "./config/env.js";
import { buildAllowedOrigins } from "./config/cors-origins.js";
import { enforceCloudflareOrigin } from "./middleware/cloudflare-origin.js";
import { requestId } from "./middleware/request-id.js";
import { globalLimiter } from "./middleware/rate-limit.js";
import { errorHandler } from "./middleware/error-handler.js";
import { healthRoutes } from "./routes/health.js";
import { exportRoutes } from "./routes/exports.js";
import { formRoutes } from "./routes/forms.js";
import { mediaRoutes } from "./routes/media.js";
import { githubRoutes } from "./routes/github.js";
import { stopWebBoss } from "./services/job-queue.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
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
// When CLOUDFLARE_ORIGIN_SECRET is configured, require Cloudflare's injected
// secret before parsing bodies. This blocks direct Railway-origin bypasses and
// makes CF-Connecting-IP safe to use for the rate limiters below.
app.use(enforceCloudflareOrigin);
// Verify the origin before CORS can short-circuit OPTIONS requests.
app.use(cors({ origin: isDev ? true : buildAllowedOrigins(env) }));
// Health checks must remain available even when a client's API quota is spent.
app.use("/api/v1", healthRoutes);
// Mount once: putting the same limiter before each router counts fallthrough
// requests repeatedly. Static assets are outside this API-only quota.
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
    console.log(`[web] ${isDev ? "Dev" : "Prod"} server running on http://localhost:${String(env.PORT)}`);
  });

  // Graceful shutdown
  const shutdown = async (signal: string) => {
    console.log(`[web] ${signal} received, shutting down gracefully`);
    // Release the shared pg-boss pool's Postgres connections before exiting so a
    // redeploy doesn't briefly stack old + new replicas against the session pooler.
    void stopWebBoss();
    const closeServer = new Promise<void>((resolve) => {
      server.close(() => { resolve(); });
    });
    setTimeout(() => { process.exit(1); }, 10_000);
    // Wait for both HTTP connections and buffered Sentry events before exiting.
    await Promise.all([closeServer, Sentry.flush(2000)]);
    process.exit(0);
  };

  process.on("SIGTERM", () => { void shutdown("SIGTERM"); });
  process.on("SIGINT", () => { void shutdown("SIGINT"); });
}

start().catch((err: unknown) => { console.error(err); process.exit(1); });
