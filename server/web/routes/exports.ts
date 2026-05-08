import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { exportLimiter } from "../middleware/rate-limit.js";

const router = Router();

const createExportSchema = z.object({
  pageId: z.string().uuid(),
  targetRepo: z.string().optional(),
});

router.post(
  "/exports",
  requireAuth,
  exportLimiter,
  validate(createExportSchema),
  (req, res) => {
    const { pageId, targetRepo } = req.body as z.infer<typeof createExportSchema>;
    const userId = req.user?.id ?? "unknown";

    // Stub: In full implementation, this inserts into export_jobs and enqueues via pg-boss
    const jobId = crypto.randomUUID();
    console.log(`[exports] Job ${jobId} created for page ${pageId} by user ${userId}, repo: ${targetRepo ?? "none"}`);

    res.status(202).json({ jobId });
  },
);

router.get("/exports/:id", requireAuth, (req, res) => {
  const jobId = req.params.id;

  // Stub: In full implementation, reads from export_jobs table
  res.json({
    id: jobId,
    status: "queued",
    result: null,
    error: null,
    updatedAt: new Date().toISOString(),
  });
});

export { router as exportRoutes };
