import { Router } from "express";
import { r2MediaStatus } from "../../shared/r2-media.js";
import { requireAuth, requireAdmin } from "../middleware/auth.js";
import { readinessLimiter } from "../middleware/rate-limit.js";
import { runReadinessChecks } from "../services/health-checks.js";
import { getLogger } from "../../shared/logger.js";

/**
 * Owns: `GET /api/v1/readiness` and `GET /api/v1/health/diagnostics` (base
 * path `/api/v1`, mounted in server/web/app.ts behind the global rate
 * limiter). The health-shaped endpoints that are NOT constant-cost, split out
 * of routes/health.ts so they can be mounted after the global rate limiter
 * while pure liveness stays in front of it. Readiness does a live round-trip
 * to every backing dependency; diagnostics reads process state and config.
 */
const router = Router();

/**
 * Readiness: unlike `/health` (pure liveness), this does a live round-trip to
 * each backing dependency (Postgres via pg-boss, Supabase, R2) and returns 503
 * when a gating one is unreachable — so an orchestrator can hold traffic until
 * the app can actually serve it, without restarting the pod on transient
 * dependency blips.
 *
 * It stays unauthenticated (an orchestrator has no credentials) but carries its
 * own tight per-IP limiter on top of the global quota: each hit costs three
 * dependency round-trips, so an anonymous caller must not be able to turn it
 * into an amplifier against our own infrastructure.
 */
router.get("/readiness", readinessLimiter, async (_req, res) => {
  const { ready, checks } = await runReadinessChecks();
  if (!ready) {
    getLogger().warn({ checks }, "readiness check failed");
  }
  res.status(ready ? 200 : 503).json({
    status: ready ? "ready" : "not_ready",
    service: "web",
    timestamp: new Date().toISOString(),
    // Allow-list public fields: dependency exceptions can contain internal
    // hostnames, addresses, and database usernames. Keep them in logs only.
    checks: checks.map(({ name, status, gating, latencyMs }) => ({ name, status, gating, latencyMs })),
  });
});

// Admin-only diagnostics. Surfaces the process footprint and the (non-secret but
// still infra-revealing) R2 media config snapshot used to debug the "Migrate to
// R2" tool — e.g. a wrong/absent R2_MEDIA_BUCKET that defaults to `sdc-media`
// and fails uploads with NoSuchBucket. Gated so this detail is never exposed
// to anonymous callers.
router.get("/health/diagnostics", requireAuth, requireAdmin, (_req, res) => {
  const mem = process.memoryUsage();
  res.json({
    status: "ok",
    service: "web",
    timestamp: new Date().toISOString(),
    memory: {
      rss: Math.round(mem.rss / 1024 / 1024),
      heapUsed: Math.round(mem.heapUsed / 1024 / 1024),
      heapTotal: Math.round(mem.heapTotal / 1024 / 1024),
    },
    uptime: Math.round(process.uptime()),
    r2Media: r2MediaStatus(),
  });
});

export { router as diagnosticsRoutes };
