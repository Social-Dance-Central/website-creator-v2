import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { uploadLimiter } from "../middleware/rate-limit.js";

const router = Router();

router.post("/upload-url", requireAuth, uploadLimiter, (req, res) => {
  // Stub: In full implementation, generates R2 presigned upload URL
  const userId = req.user?.id ?? "unknown";
  console.log(`[media] Upload URL requested by user ${userId}`);
  res.json({ uploadUrl: "stub://not-implemented", expiresIn: 3600 });
});

export { router as mediaRoutes };
