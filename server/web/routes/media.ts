/**
 * Owns: `/api/v1/upload-url`, `/upload-svg`, `/delete-media`,
 * `/transcode-video`, `/generate-image-variants`, `/cleanup-page-media`, and
 * `/migrate-media-to-r2` (base path `/api/v1`, mounted in server/web/app.ts).
 * Authorizes page-scoped R2 media uploads (incl. sanitized SVG), deletion,
 * background processing (transcode/variants), and maintenance jobs.
 */
import { Router } from "express";
import { z } from "zod";
import { requireAuth, requireAdmin } from "../middleware/auth.js";
import { authorizeOwnership, isPageMediaKey } from "../middleware/authorize.js";
import { validated } from "../middleware/validate.js";
import { uploadLimiter, deleteMediaLimiter, cleanupPageMediaLimiter } from "../middleware/rate-limit.js";
import { DELETE_KEYS_BODY_LIMIT, jsonBody, SVG_BODY_LIMIT, URL_LIST_BODY_LIMIT } from "../middleware/json-body.js";
import {
  isR2MediaConfigured,
  generateMediaUploadUrl,
  deleteMediaObjects,
  listKeysByPrefix,
  migrateUrlsToR2,
  mediaKeyFromPublicUrl,
  mediaPublicUrlForKey,
  putMediaObject,
} from "../../shared/r2-media.js";
import { mediaKeyPrefixForPage, mediaUploadPathForPage } from "../../shared/media-keys.js";
import { isRasterKey } from "../../shared/image-variants.js";
import { enqueue, enqueueMany, isQueueConfigured } from "../services/job-queue.js";
import { QUEUES } from "../../shared/queue-policy.js";
import { getLogger } from "../../shared/logger.js";

const router = Router();

/**
 * Derive a short hex token (8 chars) from a string. Used to prefix migrated
 * filenames so two source URLs that share a basename (e.g. two `image.jpg`s
 * under different folders) are unlikely to collide in R2.
 *
 * A 32-bit non-cryptographic hash: stable for a given input, but NOT
 * collision-free and not a security boundary. Two distinct URLs can produce the
 * same token; the practical consequence is one migrated file overwriting
 * another within the same page prefix.
 */
function shortHash(input: string): string {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (Math.imul(31, hash) + input.charCodeAt(i)) | 0;
  }
  return (hash >>> 0).toString(16).padStart(8, "0").slice(0, 8);
}

/**
 * Build a collision-resistant filename for a source URL: `{hash}-{basename}`,
 * where basename is the last path segment of the URL (sanitized). Falls back
 * to a generic name when the URL has no usable basename. As noted on
 * {@link shortHash}, the hash is not collision-free, so a same-tenant
 * overwrite is still possible.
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

/**
 * Object keys the transcode job is allowed to touch. The job re-encodes IN
 * PLACE, so pointing it at anything else (an image, a PDF, an exported bundle)
 * would destroy that object. Extension-based on purpose: the key is all the job
 * has before it downloads.
 */
const VIDEO_KEY_PATTERN = /\.(mp4|mov|m4v|webm|avi|mkv)$/i;

/** Strip any `?query`/`#hash` so a cache-busted URL resolves the stored key. */
function keyFromUrl(url: string): string | null {
  return mediaKeyFromPublicUrl(url)?.split(/[?#]/)[0] ?? null;
}

// Restrict uploads to a safe set of media MIME types. Kept in parity with the
// client's `ALLOWED_FILE_TYPES` (src/lib/media-upload.ts) MINUS `image/svg+xml`:
// SVG deliberately never reaches this presign path — it must go through
// `/upload-svg`'s sanitizer instead (generateMediaUploadUrl hard-refuses any
// "svg" content type; see server/shared/r2-media.ts). Parity enforced by
// src/lib/__tests__/upload-allowlist-parity.test.ts.
const ALLOWED_CONTENT_TYPES = [
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "video/mp4",
  "video/webm",
  "application/pdf",
  "audio/mpeg",
  "audio/wav",
  // Archives
  "application/zip",
  "application/x-zip-compressed",
  // Office documents
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  // Plain text / CSV
  "text/plain",
  "text/csv",
] as const;

const uploadUrlSchema = z.object({
  pageId: z.guid(),
  filename: z.string().min(1).max(255),
  contentType: z.enum(ALLOWED_CONTENT_TYPES),
});

/** Max object keys per delete request (matches the migrate endpoint's URL cap). */
const MAX_DELETE_KEYS = 200;

/**
 * An R2 object key as this app mints them: page prefixes (`pages/<id>/…`),
 * legacy section-id download prefixes, and `uploads/…`. Same charset as the
 * upload path plus `.` for filenames; must not start with `/` or `.`.
 */
const mediaKeySchema = z
  .string()
  .min(1)
  .max(1024) // R2/S3 key limit
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9/_.-]*$/, "Invalid media key");

const deleteMediaSchema = z.object({
  pageId: z.guid(),
  keys: z.array(mediaKeySchema).min(1).max(MAX_DELETE_KEYS),
});

const transcodeVideoSchema = z.object({
  pageId: z.guid(),
  // Public CDN URL returned by the upload flow; the worker resolves it to an R2
  // key. Non-R2 (foreign/legacy) URLs are accepted but no-op.
  url: z.url(),
});

router.post(
  "/upload-url",
  requireAuth,
  uploadLimiter,
  jsonBody(),
  authorizeOwnership,
  validated(uploadUrlSchema, async (req, res) => {
    const { pageId, filename, contentType } = req.body;

    if (!isR2MediaConfigured()) {
      // Signal the client that media storage is unavailable; it surfaces an error
      // (there is no fallback store).
      res.json({ configured: false });
      return;
    }

    try {
      const out = await generateMediaUploadUrl(mediaUploadPathForPage(pageId), filename, contentType);
      res.json({
        configured: true,
        uploadUrl: out.uploadUrl,
        publicUrl: out.publicUrl,
        key: out.key,
      });
    } catch (error) {
      getLogger().error({ err: error }, "failed to create upload URL");
      res.status(500).json({ error: "Failed to create upload URL" });
    }
  }),
);

const svgUploadSchema = z.object({
  pageId: z.guid(),
  filename: z.string().min(1).max(255),
  svg: z.string().min(1).max(2 * 1024 * 1024),
});
router.post("/upload-svg", requireAuth, uploadLimiter, jsonBody(SVG_BODY_LIMIT), authorizeOwnership, validated(svgUploadSchema, async (req, res) => {
  if (!isR2MediaConfigured()) { res.status(503).json({ error: "Media storage unavailable" }); return; }
  const { pageId, svg } = req.body;
  const { sanitizeSvg } = await import("../../shared/sanitize-svg.js");
  let body: Buffer;
  try { body = sanitizeSvg(Buffer.from(svg)); }
  catch { res.status(400).json({ error: "This SVG could not be safely processed (maximum 2 MB)." }); return; }
  const key = `${mediaUploadPathForPage(pageId)}/${crypto.randomUUID()}.svg`;
  await putMediaObject(key, body, "image/svg+xml");
  res.json({ publicUrl: mediaPublicUrlForKey(key) });
}));

router.post(
  "/delete-media",
  requireAuth,
  requireAdmin,
  deleteMediaLimiter,
  jsonBody(DELETE_KEYS_BODY_LIMIT),
  authorizeOwnership,
  validated(deleteMediaSchema, async (req, res) => {
    const { pageId, keys } = req.body;

    if (keys.some((key) => !isPageMediaKey(key, pageId))) {
      res.status(404).json({ error: "Media not found" }); return;
    }

    if (!isR2MediaConfigured()) {
      res.json({ configured: false });
      return;
    }

    try {
      const deleted = await deleteMediaObjects(keys);
      res.json({ deleted });
    } catch (error) {
      getLogger().error({ err: error }, "failed to delete media");
      res.status(500).json({ error: "Failed to delete media" });
    }
  }),
);

/**
 * Enqueue a background job to re-encode an uploaded video to web-safe
 * H.264 + faststart (overwriting it in place). Fire-and-forget from the client:
 * a missing/failed enqueue only means the original bytes are served (which may
 * not play on Android/iOS), never a failed upload. No-op for non-R2 URLs.
 */
router.post(
  "/transcode-video",
  requireAuth,
  uploadLimiter,
  jsonBody(),
  authorizeOwnership,
  validated(transcodeVideoSchema, async (req, res) => {
    const { pageId, url } = req.body;

    if (!isR2MediaConfigured()) {
      res.json({ enqueued: false, reason: "r2-not-configured" });
      return;
    }

    const key = keyFromUrl(url);
    if (!key || !isPageMediaKey(key, pageId)) {
      res.status(404).json({ error: "Media not found" }); return;
    }

    // The job overwrites the object in place, so it must never be aimed at a
    // non-video the caller does happen to own (an image, a PDF, a JSON export).
    if (!VIDEO_KEY_PATTERN.test(key)) {
      res.status(400).json({ error: "Not a video object" }); return;
    }

    try {
      if (!isQueueConfigured()) {
        res.json({ enqueued: false, reason: "queue-unavailable" });
        return;
      }
      // Enqueue via the shared web pg-boss instance (single process-wide pool).
      // Retry policy (retryLimit/retryDelay/deadLetter) comes from queuePolicy()
      // inside enqueue() itself — no need to repeat it here.
      await enqueue(QUEUES.transcodeVideo, { key, pageId, userId: req.user?.id });

      res.json({ enqueued: true });
    } catch (error) {
      getLogger().error({ err: error }, "failed to enqueue transcode-video job");
      res.status(500).json({ error: "Failed to enqueue transcode" });
    }
  }),
);

const generateVariantsSchema = z.object({
  pageId: z.guid(),
  // Public CDN URLs returned by the upload flow; the worker resolves each to an
  // R2 key. Every URL must resolve to page-owned media (see isPageMediaKey
  // below) or the WHOLE batch 404s — a foreign/non-R2 URL is rejected, not
  // dropped. Only non-raster (svg/gif) URLs that ARE page-owned are silently
  // skipped from the enqueue set. One request can cover a whole gallery drop;
  // all resolved keys are enqueued in a single batched `enqueueMany()`
  // round-trip (see below), not one `enqueue()` call per key.
  urls: z.array(z.url()).min(1).max(200),
});

/**
 * Enqueue background jobs to generate resized WebP variants for just-uploaded
 * images. Fire-and-forget from the client (one request per drop, covering the
 * whole gallery): a missing/failed enqueue only means the public renderer
 * falls back to Cloudflare runtime transforms, never a failed upload. Any URL
 * that isn't page-owned media 404s the whole batch (see the ownership check
 * below); only non-raster (svg/gif) page-owned keys are silently dropped from
 * the enqueue set.
 */
router.post(
  "/generate-image-variants",
  requireAuth,
  uploadLimiter,
  jsonBody(URL_LIST_BODY_LIMIT),
  authorizeOwnership,
  validated(generateVariantsSchema, async (req, res) => {
    const { pageId, urls } = req.body;

    if (!isR2MediaConfigured()) {
      res.json({ enqueued: 0 });
      return;
    }

    if (urls.some((url) => {
      const key = keyFromUrl(url);
      return !key || !isPageMediaKey(key, pageId);
    })) {
      res.status(404).json({ error: "Media not found" }); return;
    }

    // Resolve each URL → R2 key, keeping only raster objects that live in R2.
    // Strip any ?query/#hash so a URL with a cache-buster resolves the SAME key
    // the renderer would target (mediaKeyFromPublicUrl otherwise keeps it).
    const keys = Array.from(
      new Set(
        urls
          .map((url) => keyFromUrl(url))
          .filter((key): key is string => key !== null && isRasterKey(key)),
      ),
    );

    if (keys.length === 0) {
      res.json({ enqueued: 0 });
      return;
    }

    try {
      if (!isQueueConfigured()) {
        res.json({ enqueued: 0, reason: "queue-unavailable" });
        return;
      }
      // All keys enqueued in a single pg-boss `insert()` round-trip against the
      // shared web pg-boss instance (single process-wide pool), instead of one
      // awaited `enqueue()`/`send()` per key. enqueueMany() applies the same
      // retry/expiry/dead-letter policy queuePolicy() would give each item.
      await enqueueMany(
        QUEUES.generateImageVariants,
        keys.map((key) => ({ key, pageId, userId: req.user?.id })),
      );

      res.json({ enqueued: keys.length });
    } catch (error) {
      getLogger().error({ err: error }, "failed to enqueue generate-image-variants jobs");
      res.status(500).json({ error: "Failed to enqueue image variants" });
    }
  }),
);

const cleanupPageMediaSchema = z.object({
  pageId: z.guid(),
});

router.post(
  "/cleanup-page-media",
  requireAuth,
  // Admin-only: this bulk-deletes ALL media under a page prefix and takes only a
  // pageId, so it must not be callable by arbitrary authenticated users
  // (mirrors the admin gate on migrate-media-to-r2).
  requireAdmin,
  cleanupPageMediaLimiter,
  jsonBody(),
  authorizeOwnership,
  validated(cleanupPageMediaSchema, async (req, res) => {
    const { pageId } = req.body;

    if (!isR2MediaConfigured()) {
      res.json({ success: true, message: "R2 not configured" });
      return;
    }

    try {
      const deleted = await deleteMediaObjects(
        await listKeysByPrefix(mediaKeyPrefixForPage(pageId)),
      );
      res.json({ success: true, deleted });
    } catch (error) {
      getLogger().error({ err: error }, "failed to clean up page media");
      res.status(500).json({ error: "Failed to clean up page media" });
    }
  }),
);

const migrateMediaSchema = z.object({
  pageId: z.guid(),
  urls: z.array(z.url()).max(200),
});

router.post(
  "/migrate-media-to-r2",
  requireAuth,
  requireAdmin,
  uploadLimiter,
  jsonBody(URL_LIST_BODY_LIMIT),
  authorizeOwnership,
  validated(migrateMediaSchema, async (req, res) => {
    const { pageId, urls } = req.body;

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
        getLogger().error(
          { failedCount: errors.length, totalCount: items.length, errors },
          "migrate-media-to-r2: some files failed",
        );
      }

      // Enqueue precomputed variant generation for the freshly migrated raster
      // images, mirroring the editor upload path (client `enqueueImageVariants`
      // → /generate-image-variants). Without this, migrated gallery images have
      // no variant `srcset` and the public renderer degrades to a single
      // Cloudflare runtime transform (soft on high-DPI screens / browsers with a
      // weaker upscaler like Firefox). Best-effort and non-fatal: a queue failure
      // must never fail the migration itself (the renderer still has its
      // Cloudflare fallback).
      const variantKeys = Array.from(
        new Set(
          Object.values(urlMapping)
            .map((r2Url) => keyFromUrl(r2Url))
            .filter((key): key is string => key !== null && isRasterKey(key)),
        ),
      );
      if (variantKeys.length > 0 && isQueueConfigured()) {
        try {
          await enqueueMany(
            QUEUES.generateImageVariants,
            variantKeys.map((key) => ({ key, pageId, userId: req.user?.id })),
          );
        } catch (error) {
          getLogger().error(
            { err: error, keyCount: variantKeys.length },
            "migrate-media-to-r2: failed to enqueue image variants (non-fatal)",
          );
        }
      }

      res.json({
        configured: true,
        urlMapping,
        errors,
        migrated: Object.keys(urlMapping).length,
      });
    } catch (error) {
      getLogger().error({ err: error }, "failed to migrate media to R2");
      res.status(500).json({ error: "Migration failed" });
    }
  }),
);

export { router as mediaRoutes };
