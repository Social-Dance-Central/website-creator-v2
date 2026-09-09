import { Router } from "express";
import { r2MediaStatus } from "../../shared/r2-media.js";
import { requireAuth, requireAdmin } from "../middleware/auth.js";

const router = Router();

// Public liveness probe (unauthenticated — hit by Railway's platform healthcheck).
// Deliberately minimal: it must reveal nothing about the deployment. Process
// memory/uptime and the R2 config snapshot are infra detail and live behind the
// admin-only /health/diagnostics endpoint below.
router.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    service: "web",
    timestamp: new Date().toISOString(),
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

export { router as healthRoutes };
