/**
 * Owns: `GET /api/v1/health` — the pure liveness probe. Mounted at `/api/v1`
 * in server/web/app.ts, ahead of the global rate limiter and every other
 * router. See the route-level comment below for why it must stay
 * constant-cost; everything that does real work (dependency checks, admin
 * diagnostics) lives in server/web/routes/diagnostics.ts instead.
 */
import { Router } from "express";

const router = Router();

/**
 * Public liveness probe (unauthenticated — hit by Railway's platform healthcheck).
 *
 * This is the ONLY router mounted before the global rate limiter, so it must be
 * constant-cost and disclose nothing: the platform healthcheck has to keep
 * succeeding even while a noisy visitor has spent the API quota from the same
 * edge IP. Process memory/uptime, the R2 config snapshot and the dependency
 * round-trips are all infra detail and live in
 * server/web/routes/diagnostics.ts, which is mounted behind the limiter.
 */
router.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    service: "web",
    timestamp: new Date().toISOString(),
  });
});

export { router as healthRoutes };
