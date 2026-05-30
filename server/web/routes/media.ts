import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { uploadLimiter } from "../middleware/rate-limit.js";
import {
  isR2MediaConfigured,
  generateMediaUploadUrl,
  deleteMediaObjects,
} from "../../shared/r2-media.js";

const router = Router();

// Restrict uploads to a safe set of media MIME types.
const ALLOWED_CONTENT_TYPES = [
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "image/svg+xml",
  "video/mp4",
  "video/webm",
  "application/pdf",
  "audio/mpeg",
  "audio/wav",
] as const;

const uploadUrlSchema = z.object({
  path: z
    .string()
    .min(1)
    .max(200)
    .regex(/^[a-zA-Z0-9/_-]+$/, "Invalid path"),
  filename: z.string().min(1).max(255),
  contentType: z.enum(ALLOWED_CONTENT_TYPES),
});

const deleteMediaSchema = z.object({
  keys: z.array(z.string()),
});

router.post(
  "/upload-url",
  requireAuth,
  uploadLimiter,
  validate(uploadUrlSchema),
  async (req, res) => {
    const { path, filename, contentType } = req.body as z.infer<typeof uploadUrlSchema>;

    if (!isR2MediaConfigured()) {
      // Signal the client to fall back to Supabase Storage.
      res.json({ configured: false });
      return;
    }

    try {
      const out = await generateMediaUploadUrl(path, filename, contentType);
      res.json({
        configured: true,
        uploadUrl: out.uploadUrl,
        publicUrl: out.publicUrl,
        key: out.key,
      });
    } catch (error) {
      console.error("[media] Failed to create upload URL:", error);
      res.status(500).json({ error: "Failed to create upload URL" });
    }
  },
);

router.post(
  "/delete-media",
  requireAuth,
  validate(deleteMediaSchema),
  async (req, res) => {
    const { keys } = req.body as z.infer<typeof deleteMediaSchema>;

    if (!isR2MediaConfigured()) {
      res.json({ configured: false });
      return;
    }

    try {
      const deleted = await deleteMediaObjects(keys);
      res.json({ deleted });
    } catch (error) {
      console.error("[media] Failed to delete media:", error);
      res.status(500).json({ error: "Failed to delete media" });
    }
  },
);

export { router as mediaRoutes };
