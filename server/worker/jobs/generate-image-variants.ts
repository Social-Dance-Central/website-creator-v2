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
 * New keys are written (never overwriting the original), so normally no CDN
 * purge is needed. The exception is a variant the published site already asked
 * for: Cloudflare caches that 404 (max-age=14400), hiding the new object for
 * hours. Publish-time self-heal jobs pass `purgeCdn` so the freshly written
 * variant URLs are purged. Variant writes are idempotent: an already-present variant is skipped,
 * so re-runs (retries, backfill) are cheap. Errors throw so pg-boss retries.
 */

import sharp from "sharp";
import { getLogger } from "../../shared/logger.js";
import {
  getMediaObject,
  mediaPublicUrlForKey,
  purgeMediaCdnCache,
  putMediaObject,
  mediaObjectExists,
  headMediaObject,
  MediaObjectTooLargeError,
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

// sharp/libvips memory hygiene for a batch worker (module load = worker start).
// Without these, RSS balloons during a backfill and never returns to baseline
// while idle (observed: worker pinned at ~1.3GB for hours after a burst):
//   - cache(false): the libvips operation cache (default 50 ops / 100MB / 500
//     files) only helps repeated ops on the SAME input; we process thousands of
//     DISTINCT images, so it caches nothing reusable and just pins memory.
//   - concurrency(1): libvips defaults to CPU-core count (48 on this host) THREADS
//     PER OP; combined with VARIANT_WORKER_CONCURRENCY + the per-image Promise.all
//     that explodes thread count (→ 8GB spikes) and leaves a malloc arena per
//     thread. 1 thread/op keeps it bounded — parallelism comes from job concurrency
//     + UV_THREADPOOL_SIZE. Pair with MALLOC_ARENA_MAX=2 (env) so glibc returns
//     freed memory to the OS.
sharp.cache(false);
sharp.concurrency(1);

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
 * Downscale-sharpen radius. Applied ONLY when the resize actually shrinks the
 * image (`targetWidth < origWidth`), mimicking Cloudflare's adaptive
 * post-downscale sharpen — restoring the edge acuity a Lanczos resample softens
 * — while leaving full-size rungs (target == origWidth) untouched so an
 * already-crisp original never haloes. `0.4` is tuned against real photos: enough
 * to counter downscale softening, but low enough that it doesn't amplify
 * fabric/skin texture into noise the encoder wastes bits on (0.6 measured
 * visibly rougher in smooth areas).
 */
const SHARPEN_SIGMA = 0.4;

/**
 * AVIF encode effort — the backfill-throughput knob (AVIF is ~3× the CPU of
 * WebP): higher = smaller files but much slower. `3` roughly halves encode time
 * vs sharp's default 4 while barely moving perceptual quality (effort mainly
 * trades file size, not fidelity).
 */
const AVIF_EFFORT = 3;

// RAM-exhaustion backstop for the R2 → memory download below. An uploaded
// raster's size is only enforced CLIENT-side (MAX_IMAGE_UPLOAD_SIZE = 10 MB in
// src/constants/limits.ts) and the presigned PUT binds no ContentLength, so the
// worker can't trust an object to be within that bound — an authenticated editor
// can PUT a multi-GB object to their own page prefix. Because this handler
// BUFFERS the whole object into RAM (getMediaObject) and then decodes it with
// sharp, an oversized upload would OOM the worker and kill co-tenant jobs. 25 MB
// gives generous headroom over the 10 MB client cap (matching r2-media's
// MAX_MIGRATE_BYTES) while bounding a single image's memory footprint.
// (server/ can't import from src/, so the client limit is duplicated here — same
// pattern as MAX_TRANSCODE_INPUT_BYTES in transcode-video.ts.)
const MAX_VARIANT_SOURCE_BYTES = 25 * 1024 * 1024;

/**
 * Largest image the variant job decodes: 100 MP (a 61 MP full-frame camera fits with room).
 * sharp's default (~268 MP) let a 25 MB decompression-bomb PNG cost GB-scale decodes,
 * multiplied by the parallel clone() encodes (SEC-PUB-7; the PWA icon builder has its own,
 * lower cap, PWA_ICON_MAX_INPUT_PIXELS). Passed to EVERY sharp() call on the upload, and an
 * image over it is skipped permanently from its header, before any pixel is decoded.
 */
export const VARIANT_MAX_INPUT_PIXELS = 100_000_000;

/** Output kinds a rung can be encoded to. */
type EncodeKind = "webp" | "avif" | "nl";

/**
 * Generate + upload WebP variants for the raster object at `key`. Idempotent and
 * safe to re-run. No-op for non-raster keys / SVG / GIF.
 */
export async function handleGenerateImageVariants(
  key: string,
  opts: { nearLossless?: boolean; purgeCdn?: boolean } = {},
): Promise<void> {
  if (!isRasterKey(key) || isVariantKey(key)) {
    getLogger().info({ key }, "skipping non-raster/variant key");
    return;
  }

  // Pre-flight size guard (HEAD before the buffering GET). The presigned PUT
  // binds no ContentLength, so the 10 MB client cap is NOT server-enforced — an
  // authenticated editor can upload a multi-GB object to their own page prefix.
  // Buffering that into RAM below (getMediaObject → sharp decode) would OOM the
  // worker and kill co-tenant jobs. An oversized object is a PERMANENT skip
  // (log + return, no throw — mirrors the missing-object skip so pg-boss doesn't
  // retry a poison job 3×). A missing / failed HEAD is treated the same as a
  // missing object → permanent skip; a TRANSIENT HEAD error is rethrown so
  // pg-boss retries (otherwise an R2 blip during HEAD would permanently forgo
  // variants for that image), mirroring the getMediaObject error handling below.
  try {
    const head = await headMediaObject(key);
    if (
      typeof head.contentLength === "number" &&
      head.contentLength > MAX_VARIANT_SOURCE_BYTES
    ) {
      getLogger().warn(
        { key, contentLength: head.contentLength, limit: MAX_VARIANT_SOURCE_BYTES },
        "skipping: source object exceeds the variant size limit",
      );
      return;
    }
  } catch (err) {
    if (isMissingObjectError(err)) {
      getLogger().warn({ key }, "skipping: source object not found");
      return;
    }
    throw err; // transient R2 error → let pg-boss retry
  }

  getLogger().info({ key }, "downloading image");
  let object: Awaited<ReturnType<typeof getMediaObject>>;
  try {
    // Pass maxBytes as belt-and-suspenders: HEAD may report no ContentLength, so
    // the GET re-checks the actual buffered length and rejects an oversized body.
    object = await getMediaObject(key, MAX_VARIANT_SOURCE_BYTES);
  } catch (err) {
    if (isMissingObjectError(err)) {
      // Source object no longer exists (deleted, or a stale job for a key the
      // media-prefix migration re-homed). Permanent — skip without throwing so
      // pg-boss doesn't retry it 3× to no avail.
      getLogger().warn({ key }, "skipping: source object not found");
      return;
    }
    if (err instanceof MediaObjectTooLargeError) {
      // Oversized object slipped past the HEAD guard (absent ContentLength).
      // Permanent — skip without throwing so pg-boss doesn't retry it 3×.
      getLogger().warn({ key, err }, "skipping: source object exceeds the variant size limit");
      return;
    }
    throw err; // transient R2 error → let pg-boss retry
  }
  const { body, contentType } = object;
  if (isSkippableContentType(contentType)) {
    getLogger().info({ key, contentType: contentType ?? "?" }, "skipping: unsupported content type");
    return;
  }

  // A corrupt/unreadable image (sharp can't parse it) or a non-positive width is
  // a PERMANENT failure — log and return so pg-boss does NOT retry it 3× to no
  // avail. R2 errors above (get/put) still throw, so transient R2 hiccups retry.
  // sharp types `width` as a required number, but it can be `undefined` at
  // runtime for some inputs; declare it as optional here (against the library
  // type) so the `typeof` guard below is honored rather than relying on the
  // `<= 0` check, since `undefined <= 0` is `false` and would slip through to
  // `Math.min(width, undefined)` → NaN → a throwing resize().
  let origWidth: number | undefined;
  let origHeight: number | undefined;
  try {
    const metadata = await sharp(body, { limitInputPixels: VARIANT_MAX_INPUT_PIXELS }).metadata();
    origWidth = metadata.width;
    origHeight = metadata.height;
  } catch (error) {
    getLogger().warn({ key, err: error }, "skipping: cannot read image metadata");
    return;
  }
  if (typeof origWidth === "number" && typeof origHeight === "number" && origWidth * origHeight > VARIANT_MAX_INPUT_PIXELS) {
    getLogger().warn({ key, origWidth, origHeight }, "skipping: image above the pixel limit");
    return;
  }
  if (typeof origWidth !== "number" || origWidth <= 0) {
    getLogger().warn({ key, origWidth }, "skipping: invalid image width");
    return;
  }

  // Decode the source ONCE and encode every variant off `base.clone()` in
  // PARALLEL. Re-decoding a multi-megapixel original per rung (up to 16 encodes) was
  // the dominant per-image cost; sharing the decode via clone() + running the
  // encodes concurrently cuts single-image time ~1.7× with byte-identical output
  // (a raw-buffer decode would be faster still but drops colour management and
  // shifts the result — measurably, dssim ≈ 1e-3 — so it is deliberately avoided).
  const base = sharp(body, { limitInputPixels: VARIANT_MAX_INPUT_PIXELS });

  /** Encode one rung from a fresh clone of the shared decode. */
  const encode = (targetWidth: number, kind: EncodeKind, quality: number): Promise<Buffer> => {
    const resized = base.clone().resize({ width: targetWidth, withoutEnlargement: true });
    const pipe = targetWidth < origWidth ? resized.sharpen({ sigma: SHARPEN_SIGMA }) : resized;
    if (kind === "avif") {
      return pipe.avif({ quality, effort: AVIF_EFFORT, chromaSubsampling: "4:2:0" }).toBuffer();
    }
    if (kind === "nl") {
      return pipe.webp({ nearLossless: true, quality: 80 }).toBuffer();
    }
    return pipe.webp({ quality, smartSubsample: true, effort: 5 }).toBuffer();
  };

  // Plan every write: EVERY lossy ladder rung as BOTH WebP (universal baseline)
  // and AVIF (denser, offered first via the renderer's `<picture>`), PLUS, when
  // requested, a near-lossless WebP at the small logo widths. Never upscale —
  // cap each encode at origWidth; rungs wider than the original collapse to the
  // same targetWidth and share an `encodeKey`, so each distinct (kind,
  // targetWidth, quality) is encoded ONCE and its buffer written to every rung
  // key that maps to it.
  interface PlannedWrite {
    variantKey: string;
    contentType: string;
    encodeKey: string;
    targetWidth: number;
    kind: EncodeKind;
    quality: number;
  }
  const plan: PlannedWrite[] = [];
  for (const width of VARIANT_WIDTHS) {
    const targetWidth = Math.min(width, origWidth);
    const webpQ = webpQualityForWidth(width);
    const avifQ = avifQualityForWidth(width);
    plan.push({
      variantKey: variantKeyForKey(key, width),
      contentType: "image/webp",
      encodeKey: `webp:${String(targetWidth)}@${String(webpQ)}`,
      targetWidth, kind: "webp", quality: webpQ,
    });
    plan.push({
      variantKey: variantKeyForKey(key, width, "lossy", "avif"),
      contentType: "image/avif",
      encodeKey: `avif:${String(targetWidth)}@${String(avifQ)}`,
      targetWidth, kind: "avif", quality: avifQ,
    });
  }
  if (opts.nearLossless === true) {
    for (const width of NEAR_LOSSLESS_WIDTHS) {
      const targetWidth = Math.min(width, origWidth);
      plan.push({
        variantKey: variantKeyForKey(key, width, "nearLossless"),
        contentType: "image/webp",
        encodeKey: `nl:${String(targetWidth)}`,
        targetWidth, kind: "nl", quality: 80,
      });
    }
  }

  // Cap simultaneous R2 round-trips per image. A single image plans 14 lossy
  // (7 widths × WebP+AVIF) writes, plus 2 more when near-lossless is requested;
  // firing all their existence checks / uploads at once (unbounded Promise.all)
  // — multiplied by VARIANT_WORKER_CONCURRENCY pollers × replicas — saturates
  // the S3 client's socket pool, so new connections can't be dialed inside
  // connectionTimeout ("@smithy/node-http-handler ... did not establish a
  // connection"). 6 keeps the fan-out socket-pool-friendly (same chunked-batch
  // idiom as ENCODE_BATCH_SIZE below and generate-export.ts's uploads).
  const IO_BATCH_SIZE = 6;

  // Idempotent: skip rungs already present (checks batched to bound fan-out).
  const present: boolean[] = [];
  for (let i = 0; i < plan.length; i += IO_BATCH_SIZE) {
    const batch = plan.slice(i, i + IO_BATCH_SIZE);
    present.push(...(await Promise.all(batch.map((w) => mediaObjectExists(w.variantKey)))));
  }
  const todo = plan.filter((_, i) => !present[i]);
  const skipped = plan.length - todo.length;

  // Encode each distinct rung once (deduped by encodeKey), in small batches —
  // running every rung's encode concurrently (unbounded Promise.all) spikes
  // libvips thread/memory usage on images with many ladder rungs; ENCODE_BATCH_SIZE
  // caps the fan-out the same way generate-export.ts batches its R2 uploads.
  const encodeParams = new Map<string, PlannedWrite>();
  for (const w of todo) encodeParams.set(w.encodeKey, w);
  const encodeEntries = [...encodeParams];
  const ENCODE_BATCH_SIZE = 4;
  const encoded = new Map<string, Buffer>();
  for (let i = 0; i < encodeEntries.length; i += ENCODE_BATCH_SIZE) {
    const batch = encodeEntries.slice(i, i + ENCODE_BATCH_SIZE);
    await Promise.all(
      batch.map(async ([k, w]) => {
        encoded.set(k, await encode(w.targetWidth, w.kind, w.quality));
      }),
    );
  }

  // Upload every planned write (each reuses its shared encoded buffer), batched
  // to IO_BATCH_SIZE so the per-image PutObject fan-out stays within the R2
  // socket pool. A rejected upload still fails the whole job → pg-boss retries;
  // already-uploaded rungs are skipped on the next attempt (idempotent).
  //
  // Free each encoded buffer as soon as its LAST consumer has uploaded, so we
  // don't pin all ~14 variant buffers (16 when near-lossless is requested) of a
  // full-res image until the whole upload loop finishes — the freed memory is
  // what glibc (MALLOC_ARENA_MAX=2) returns to the OS. Deletion must be
  // refcount-aware: several rungs can share one
  // encodeKey (widths > origWidth collapse to the same targetWidth), so a naive
  // delete-after-first-upload would drop a buffer a later rung still needs.
  const remaining = new Map<string, number>();
  for (const w of todo) remaining.set(w.encodeKey, (remaining.get(w.encodeKey) ?? 0) + 1);
  for (let i = 0; i < todo.length; i += IO_BATCH_SIZE) {
    const batch = todo.slice(i, i + IO_BATCH_SIZE);
    await Promise.all(
      batch.map(async (w) => {
        const buf = encoded.get(w.encodeKey);
        if (!buf) throw new Error(`[generate-image-variants] missing encode ${w.encodeKey}`);
        await putMediaObject(w.variantKey, buf, w.contentType);
        const left = (remaining.get(w.encodeKey) ?? 1) - 1;
        if (left <= 0) {
          remaining.delete(w.encodeKey);
          encoded.delete(w.encodeKey);
        } else {
          remaining.set(w.encodeKey, left);
        }
      }),
    );
  }

  // Best effort (purgeMediaCdnCache never throws): drop the CDN's cached 404s
  // for the variants just written.
  if (opts.purgeCdn === true && todo.length > 0) {
    await purgeMediaCdnCache(todo.map((w) => mediaPublicUrlForKey(w.variantKey)));
  }

  getLogger().info(
    { key, origWidth, wrote: todo.length, skipped, nearLossless: opts.nearLossless === true, purgeCdn: opts.purgeCdn === true },
    "generated image variants",
  );
}
