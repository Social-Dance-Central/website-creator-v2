import express from "express";
import helmet from "helmet";
import cors from "cors";
import { env } from "./config/env.js";
import { buildAllowedOrigins } from "./config/cors-origins.js";
import { enforceCloudflareOrigin } from "./middleware/cloudflare-origin.js";
import { requestId } from "./middleware/request-id.js";
import { requestContext } from "./middleware/request-context.js";
import { requestLogger } from "./middleware/request-logger.js";
import { globalLimiter } from "./middleware/rate-limit.js";
import { healthRoutes } from "./routes/health.js";
import { diagnosticsRoutes } from "./routes/diagnostics.js";
import { exportRoutes } from "./routes/exports.js";
import { liveScoresRoutes } from "./routes/live-scores.js";
import { formRoutes } from "./routes/forms.js";
import { mediaRoutes } from "./routes/media.js";
import { githubRoutes } from "./routes/github.js";

/**
 * Largest JSON request body the API parses (page saves, imports). The exported site's
 * server.js (`server/worker/templates/server/core.mjs`) is a standalone program, so it keeps
 * its own literal of the same value.
 */
export const JSON_BODY_LIMIT = "10mb";

/**
 * Build the API app: security headers, correlation, origin enforcement, CORS,
 * rate limiting and every `/api/v1` router — in that exact order.
 *
 * Deliberately does NOT listen, serve static assets, or install an error
 * handler. Those belong to the bootstrap in index.ts, which appends the Vite /
 * static / SPA fallbacks and only then the error handlers (an error handler
 * registered before them can never see their failures). Keeping the routes in a
 * pure factory is what lets tests drive the real middleware chain with supertest
 * instead of stubbing `express.application.listen`.
 */
export function createApp(): express.Express {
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

  // Liveness must stay answerable even when a visitor's API quota is spent, so
  // it (and ONLY it) is mounted before the limiter. /readiness and
  // /health/diagnostics are not constant-cost and stay behind the quota.
  app.use("/api/v1", healthRoutes);
  // Mount the global limiter once: placing it before each router would charge a
  // single fallthrough request repeatedly. Static assets are outside this quota.
  app.use("/api/v1", globalLimiter);
  app.use(express.json({ limit: JSON_BODY_LIMIT }));

  // API routes
  app.use("/api/v1", diagnosticsRoutes);
  app.use("/api/v1", formRoutes);
  app.use("/api/v1", exportRoutes);
  app.use("/api/v1", liveScoresRoutes);
  app.use("/api/v1", mediaRoutes);
  app.use("/api/v1", githubRoutes);

  return app;
}
