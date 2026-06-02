import { Router } from "express";
import { r2MediaStatus } from "../../shared/r2-media.js";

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

export { router as healthRoutes };
