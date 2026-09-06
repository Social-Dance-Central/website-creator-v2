/**
 * @file server/worker/jobs/generate-image-variants.ts
 * @description Resize an uploaded raster image into a ladder of WebP variants.
 *
 * When an image is uploaded (gallery, ImageSection, logo, hero, rich text), the
 * client fire-and-forgets a `generate-image-variants` job per new object. This
 * handler downloads the original from R2, and for each ladder width ≤ the
 * original width writes a resized WebP variant to a *derivable* key
 * (`{name}__w{width}.webp`, see {@link variantKeyForKey}). The public renderer
 * then builds `srcset` from those precomputed variants instead of Cloudflare's
 * runtime `/cdn-cgi/image` transforms (Cloudflare remains only as an onError
 * fallback).
 *
 * New keys are written (never overwriting the original), so no CDN purge is
 * needed. Variant writes are idempotent: an already-present variant is skipped,
 * so re-runs (retries, backfill) are cheap. Errors throw so pg-boss retries.
 */

import sharp from "sharp";
import {
  getMediaObject,
  putMediaObject,
  mediaObjectExists,
} from "../../shared/r2-media.js";
import {
  VARIANT_WIDTHS,
  NEAR_LOSSLESS_WIDTHS,
  isRasterKey,
  isVariantKey,
  variantKeyForKey,
  webpQualityForWidth,
  avifQualityForWidth,
} from "../../shared/image-variants.js";

/** True for an S3/R2 "object does not exist" error (deleted / re-homed source). */
function isMissingObjectError(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  const e = err as { name?: string; Code?: string; $metadata?: { httpStatusCode?: number } };
  return (
    e.name === "NoSuchKey" ||
    e.name === "NotFound" ||
    e.Code === "NoSuchKey" ||
    e.$metadata?.httpStatusCode === 404
  );
}

/** Content types we refuse to rasterize (vector / animated). */
function isSkippableContentType(contentType: string | undefined): boolean {
  if (!contentType) return false;
  const type = contentType.split(";")[0]?.trim().toLowerCase() ?? "";
  return type === "image/svg+xml" || type === "image/gif";
}

/**
 * Resize `body` to `targetWidth`, applying a mild unsharp mask ONLY when the
 * resize actually shrinks the image (`targetWidth < origWidth`). This mimics
 * Cloudflare's adaptive post-downscale sharpen — restoring the edge acuity a
 * Lanczos resample softens — while leaving full-size rungs (target == origWidth)
 * untouched so an already-crisp original never haloes. `sigma: 0.4` is tuned
 * against real photos: enough to counter downscale softening, but low enough
 * that it doesn't amplify fabric/skin texture into noise the encoder then wastes
 * bits on (0.6 measured visibly rougher in smooth areas). Kept inline (no shared
 * helper) so the whole chain flows from `sharp(body)` — a helper returning
 * `sharp.Sharp` trips typescript-eslint's no-unsafe-* rules.
 */
const SHARPEN_SIGMA = 0.4;

/** Encode `body` to a tuned WebP variant (smart subsampling + high effort). */
function encodeWebp(body: Buffer, targetWidth: number, origWidth: number, quality: number): Promise<Buffer> {
  const base = sharp(body).resize({ width: targetWidth, withoutEnlargement: true });
  const pipe = targetWidth < origWidth ? base.sharpen({ sigma: SHARPEN_SIGMA }) : base;
  return pipe.webp({ quality, smartSubsample: true, effort: 5 }).toBuffer();
}

/**
 * Encode `body` to an AVIF variant. `effort` is the backfill-throughput knob
 * (AVIF is ~3× the CPU of WebP): higher = smaller files but much slower. `3`
 * roughly halves encode time vs sharp's default 4 while barely moving perceptual
 * quality (effort mainly trades file size, not fidelity) — chosen so a
 * full-library backfill drains in a reasonable time.
 */
function encodeAvif(body: Buffer, targetWidth: number, origWidth: number, quality: number): Promise<Buffer> {
  const base = sharp(body).resize({ width: targetWidth, withoutEnlargement: true });
  const pipe = targetWidth < origWidth ? base.sharpen({ sigma: SHARPEN_SIGMA }) : base;
  return pipe.avif({ quality, effort: 3, chromaSubsampling: "4:2:0" }).toBuffer();
}

/**
 * Generate + upload WebP variants for the raster object at `key`. Idempotent and
 * safe to re-run. No-op for non-raster keys / SVG / GIF.
 */
export async function handleGenerateImageVariants(key: string): Promise<void> {
  if (!isRasterKey(key) || isVariantKey(key)) {
    console.log(`[generate-image-variants] Skipping non-raster/variant key: ${key}`);
    return;
  }

  console.log(`[generate-image-variants] Downloading ${key}`);
  let object: Awaited<ReturnType<typeof getMediaObject>>;
  try {
    object = await getMediaObject(key);
  } catch (err) {
    if (isMissingObjectError(err)) {
      // Source object no longer exists (deleted, or a stale job for a key the
      // media-prefix migration re-homed). Permanent — skip without throwing so
      // pg-boss doesn't retry it 3× to no avail.
      console.warn(`[generate-image-variants] Skipping ${key}: source object not found`);
      return;
    }
    throw err; // transient R2 error → let pg-boss retry
  }
  const { body, contentType } = object;
  if (isSkippableContentType(contentType)) {
    console.log(`[generate-image-variants] Skipping ${key} (contentType=${contentType ?? "?"})`);
    return;
  }

  // A corrupt/unreadable image (sharp can't parse it) or a non-positive width is
  // a PERMANENT failure — log and return so pg-boss does NOT retry it 3× to no
  // avail. R2 errors above (get/put) still throw, so transient R2 hiccups retry.
  let origWidth: number;
  try {
    const metadata = await sharp(body).metadata();
    // sharp types `width` as a required number; the `<= 0` guard below still
    // covers a degenerate 0/negative from an unexpected decode.
    origWidth = metadata.width;
  } catch (error) {
    console.warn(`[generate-image-variants] Skipping ${key}: cannot read image metadata`, error);
    return;
  }
  if (origWidth <= 0) {
    console.warn(`[generate-image-variants] Skipping ${key}: invalid image width ${String(origWidth)}`);
    return;
  }

  // Write EVERY ladder rung key (so the renderer's fixed-rung requests never
  // 404), but never upscale pixels: cap each encode at the original width. Rungs
  // wider than the original therefore reuse the full-size buffer. Each rung emits
  // BOTH a WebP (universal baseline) and an AVIF (denser, offered first via the
  // renderer's `<picture>`) variant. Encode each distinct (format, target-pixel-
  // width, quality) once and reuse it across larger rungs that collapse to the
  // same target width. Format-prefixed cache keys keep the maps disjoint.
  const encoded = new Map<string, Buffer>();
  let written = 0;
  let skipped = 0;

  for (const width of VARIANT_WIDTHS) {
    const targetWidth = Math.min(width, origWidth);

    // WebP rung.
    const webpKey = variantKeyForKey(key, width);
    if (await mediaObjectExists(webpKey)) {
      skipped += 1;
    } else {
      const quality = webpQualityForWidth(width);
      const cacheKey = `webp:${String(targetWidth)}@${String(quality)}`;
      let out = encoded.get(cacheKey);
      if (!out) {
        out = await encodeWebp(body, targetWidth, origWidth, quality);
        encoded.set(cacheKey, out);
      }
      await putMediaObject(webpKey, out, "image/webp");
      written += 1;
    }

    // AVIF rung (denser; offered first by the renderer's `<picture>`).
    const avifKey = variantKeyForKey(key, width, "lossy", "avif");
    if (await mediaObjectExists(avifKey)) {
      skipped += 1;
    } else {
      const quality = avifQualityForWidth(width);
      const cacheKey = `avif:${String(targetWidth)}@${String(quality)}`;
      let out = encoded.get(cacheKey);
      if (!out) {
        out = await encodeAvif(body, targetWidth, origWidth, quality);
        encoded.set(cacheKey, out);
      }
      await putMediaObject(avifKey, out, "image/avif");
      written += 1;
    }
  }

  // ALSO emit crisp near-lossless variants at the small logo widths. Line-art /
  // text logos smear under lossy WebP; these small `.nl.webp` copies keep edges
  // sharp at a modest storage cost. Idempotent + capped at origWidth like above.
  for (const width of NEAR_LOSSLESS_WIDTHS) {
    const variantKey = variantKeyForKey(key, width, "nearLossless");
    if (await mediaObjectExists(variantKey)) {
      skipped += 1;
      continue;
    }
    const targetWidth = Math.min(width, origWidth);
    const cacheKey = `nl:${String(targetWidth)}`;
    let out = encoded.get(cacheKey);
    if (!out) {
      out = await sharp(body)
        .resize({ width: targetWidth, withoutEnlargement: true })
        .webp({ nearLossless: true, quality: 80 })
        .toBuffer();
      encoded.set(cacheKey, out);
    }
    await putMediaObject(variantKey, out, "image/webp");
    written += 1;
  }

  console.log(
    `[generate-image-variants] ${key}: origWidth=${String(origWidth)} ` +
      `wrote=${String(written)} skipped=${String(skipped)}`,
  );
}
