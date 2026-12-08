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
import { storeRoutes } from "./routes/store.js";
import { ticketRoutes } from "./routes/tickets.js";
import { mcpRoutes } from "./routes/mcp.js";

/**
 * Build the API app: security headers, correlation, origin enforcement, CORS,
 * rate limiting and every `/api/v1` router — in that exact order. Body parsing is
 * per route, after limiter and auth.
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
  // Nothing may frame the editor, not even itself: an author iframe of the
  // editor's own origin would be unsandboxed (`allow-scripts allow-same-origin`) and could
  // swap the viewer's session (`/#access_token=…`) or clickjack `/edit/…`. Every frame the
  // editor makes is `srcdoc` (the live preview, the inert author-script frame), which no
  // response header governs, so DENY costs nothing. `frame-ancestors 'none'` is the CSP
  // form of the same rule (the only CSP directive sent: see above); exported sites keep
  // their own `SAMEORIGIN` (server/worker/templates/server/core.mjs).
  app.use(helmet({
    contentSecurityPolicy: false,
    frameguard: { action: "deny" },
    strictTransportSecurity: { maxAge: 31536000, includeSubDomains: true },
  }));
  app.use((_req, res, next) => {
    res.setHeader("Content-Security-Policy", "frame-ancestors 'none'");
    next();
  });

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

  // The Claude connector (/mcp and its discovery document): its own limiters, outside the
  // /api/v1 quota. Absent unless switched on (CLAUDE_CONNECTOR; on by default outside production).
  const connector = mcpRoutes();
  if (connector) app.use(connector);

  // Liveness must stay answerable even when a visitor's API quota is spent, so
  // it (and ONLY it) is mounted before the limiter. /readiness and
  // /health/diagnostics are not constant-cost and stay behind the quota.
  app.use("/api/v1", healthRoutes);
  // Mount the global limiter once: placing it before each router would charge a
  // single fallthrough request repeatedly. Static assets are outside this quota.
  app.use("/api/v1", globalLimiter);
  // No app-wide body parser: each route mounts `jsonBody(...)` after its own
  // limiter and auth gate (see middleware/json-body.ts), so an unauthenticated or
  // over-quota caller never makes the process buffer a request body.

  // API routes
  app.use("/api/v1", diagnosticsRoutes);
  app.use("/api/v1", formRoutes);
  app.use("/api/v1", exportRoutes);
  app.use("/api/v1", liveScoresRoutes);
  app.use("/api/v1", mediaRoutes);
  app.use("/api/v1", githubRoutes);
  app.use("/api/v1", storeRoutes);
  app.use("/api/v1", ticketRoutes);

  return app;
}
