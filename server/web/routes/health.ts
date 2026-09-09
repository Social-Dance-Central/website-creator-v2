import { Router } from "express";
import { r2MediaStatus } from "../../shared/r2-media.js";
import { runReadinessChecks } from "../services/health-checks.js";

const router = Router();

router.get("/health", (_req, res) => {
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
    // Non-secret config snapshot for debugging the "Migrate to R2" tool.
    r2Media: r2MediaStatus(),
  });
});

// Readiness: unlike /health (pure liveness), this does a live round-trip to each
// backing dependency (Postgres via pg-boss, Supabase, R2) and returns 503 when a
// gating one is unreachable — so an orchestrator can hold traffic until the app
// can actually serve it, without restarting the pod on transient dependency blips.
router.get("/readiness", async (_req, res) => {
  const { ready, checks } = await runReadinessChecks();
  res.status(ready ? 200 : 503).json({
    status: ready ? "ready" : "not_ready",
    service: "web",
    timestamp: new Date().toISOString(),
    checks,
  });
});

export { router as healthRoutes };
