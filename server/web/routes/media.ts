import { Router } from "express";
import { z } from "zod";
import { requireAuth, requireAdmin } from "../middleware/auth.js";
import { authorizeOwnership } from "../middleware/authorize.js";
import { validate } from "../middleware/validate.js";
import { uploadLimiter } from "../middleware/rate-limit.js";
import {
  isR2MediaConfigured,
  generateMediaUploadUrl,
  deleteMediaObjects,
  listKeysByPrefix,
  migrateUrlsToR2,
} from "../../shared/r2-media.js";
import { pageMediaPrefix, filterKeysToPage } from "../lib/media-paths.js";

const router = Router();

/**
 * Derive a short, stable hex token (8 chars) from a string. Used to prefix
 * migrated filenames so two source URLs that share a basename (e.g. two
 * `image.jpg`s under different folders) never collide in R2.
 */
function shortHash(input: string): string {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (Math.imul(31, hash) + input.charCodeAt(i)) | 0;
  }
  return (hash >>> 0).toString(16).padStart(8, "0").slice(0, 8);
}

/**
 * Build a collision-safe filename for a source URL: `{hash}-{basename}`, where
 * basename is the last path segment of the URL (sanitized). Falls back to a
 * generic name when the URL has no usable basename.
 */
function deriveMigrationFilename(url: string): string {
  let basename = "file";
  try {
    const parsed = new URL(url);
    const segments = parsed.pathname.split("/").filter(Boolean);
    const last = segments[segments.length - 1];
    if (last) basename = decodeURIComponent(last);
  } catch {
    // Non-parseable URL: keep the generic basename.
  }
  return `${shortHash(url)}-${basename}`;
}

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
  // The owning page. The R2 prefix is derived from this server-side; the client
  // can no longer choose an arbitrary `path` (which allowed writing into another
  // tenant's `pages/{otherId}/` prefix — IDOR).
  pageId: z.string().uuid(),
  // Optional sub-folder under the page prefix (e.g. "downloads"). Restricted to
  // a single path segment so it cannot be used to escape the page prefix.
  subdir: z
    .string()
    .max(50)
    .regex(/^[a-zA-Z0-9_-]+$/, "Invalid subdir")
    .optional(),
  filename: z.string().min(1).max(255),
  contentType: z.enum(ALLOWED_CONTENT_TYPES),
});

const deleteMediaSchema = z.object({
  // Ownership-checked page whose media is being deleted. Keys are filtered to
  // this page's prefix server-side, so raw cross-tenant keys are ignored.
  pageId: z.string().uuid(),
  keys: z.array(z.string()),
});

router.post(
  "/upload-url",
  requireAuth,
  uploadLimiter,
  validate(uploadUrlSchema),
  // Confirm the caller owns `pageId` before issuing a presigned PUT scoped to it.
  authorizeOwnership,
  async (req, res) => {
    const { pageId, subdir, filename, contentType } = req.body as z.infer<
      typeof uploadUrlSchema
    >;

    if (!isR2MediaConfigured()) {
      // Signal the client to fall back to Supabase Storage.
      res.json({ configured: false });
      return;
    }

    try {
      const out = await generateMediaUploadUrl(
        pageMediaPrefix(pageId, subdir),
        filename,
        contentType,
      );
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
  // Confirm the caller owns `pageId` before deleting anything under its prefix.
  authorizeOwnership,
  async (req, res) => {
    const { pageId, keys } = req.body as z.infer<typeof deleteMediaSchema>;

    if (!isR2MediaConfigured()) {
      res.json({ configured: false });
      return;
    }

    try {
      // Drop any key outside this page's prefix: deletion is bounded to the
      // caller's own (ownership-checked) page media, never raw cross-tenant keys.
      const scopedKeys = filterKeysToPage(keys, pageId);
      const deleted = await deleteMediaObjects(scopedKeys);
      res.json({ deleted });
    } catch (error) {
      console.error("[media] Failed to delete media:", error);
      res.status(500).json({ error: "Failed to delete media" });
    }
  },
);

const cleanupPageMediaSchema = z.object({
  pageId: z.string().uuid(),
});

router.post(
  "/cleanup-page-media",
  requireAuth,
  // Admin-only: this bulk-deletes ALL media under a page prefix and takes only a
  // pageId, so it must not be callable by arbitrary authenticated users
  // (mirrors the admin gate on migrate-media-to-r2).
  requireAdmin,
  validate(cleanupPageMediaSchema),
  async (req, res) => {
    const { pageId } = req.body as z.infer<typeof cleanupPageMediaSchema>;

    if (!isR2MediaConfigured()) {
      res.json({ success: true, message: "R2 not configured" });
      return;
    }

    try {
      const deleted = await deleteMediaObjects(
        await listKeysByPrefix(`pages/${pageId}/`),
      );
      res.json({ success: true, deleted });
    } catch (error) {
      console.error("[media] Failed to clean up page media:", error);
      res.status(500).json({ error: "Failed to clean up page media" });
    }
  },
);

const migrateMediaSchema = z.object({
  pageId: z.string().uuid(),
  urls: z.array(z.string().url()).max(200),
});

router.post(
  "/migrate-media-to-r2",
  requireAuth,
  requireAdmin,
  uploadLimiter,
  validate(migrateMediaSchema),
  async (req, res) => {
    const { pageId, urls } = req.body as z.infer<typeof migrateMediaSchema>;

    if (!isR2MediaConfigured()) {
      // Signal the client that the R2 env vars are not set.
      res.json({ configured: false });
      return;
    }

    try {
      const items = urls.map((url) => ({
        originalUrl: url,
        filename: deriveMigrationFilename(url),
      }));

      const { urlMapping, errors } = await migrateUrlsToR2(pageId, items);

      if (errors.length > 0) {
        // Per-file failures are otherwise swallowed; log the reasons (e.g.
        // NoSuchBucket, AccessDenied, HTTP 403) so they're visible in web logs.
        console.error(
          `[media] migrate-media-to-r2: ${String(errors.length)} of ${String(items.length)} failed:`,
          errors,
        );
      }

      res.json({
        configured: true,
        urlMapping,
        errors,
        migrated: Object.keys(urlMapping).length,
      });
    } catch (error) {
      console.error("[media] Failed to migrate media to R2:", error);
      res.status(500).json({ error: "Migration failed" });
    }
  },
);

export { router as mediaRoutes };
