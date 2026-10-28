/**
 * Image URL helpers for responsive `src`/`srcSet` on media-CDN images.
 *
 * Preferred path (default): serve *precomputed* resized WebP variants generated
 * at upload time by the `generate-image-variants` worker job. Their keys are
 * derivable from the original (`{name}__w{width}.webp`, see
 * `@shared/image-variants`), so the renderer builds `src`/`srcSet` pointing
 * straight at them — no runtime image service in the hot path.
 *
 * Fallback path: Cloudflare Image Resizing (`/cdn-cgi/image/...`). Used when
 * precomputed variants are disabled (`VITE_ENABLE_PRECOMPUTED_VARIANTS="false"`)
 * and as the `onError` fallback for the rare/transient case where a variant is
 * missing (async job not finished yet, backfill pending). `cdnFallbackUrl` +
 * `handleImgVariantError` implement that fallback.
 *
 * Only URLs whose origin is the media CDN are transformed. Every other URL
 * (Supabase render URLs, external hosts, `blob:`/`data:` editor previews,
 * relative `/media/…` export paths) is returned unchanged. Kill switches:
 * `VITE_ENABLE_PRECOMPUTED_VARIANTS="false"` (precomputed path),
 * `VITE_ENABLE_CF_IMAGE_RESIZE="false"` (Cloudflare fallback path).
 */

import type { SyntheticEvent } from "react";
import {
  VARIANT_WIDTHS,
  NEAR_LOSSLESS_WIDTHS,
  isRasterUrl,
  variantUrlForUrl,
  variantSrcSet,
  type VariantProfile,
} from "@shared/image-variants";

const DEFAULT_MEDIA_CDN_ORIGIN = "https://media.socialdancecentral.com";

function mediaCdnOrigin(): string {
  const override = import.meta.env.VITE_MEDIA_CDN_ORIGIN as string | undefined;
  return override?.trim() ? override.trim() : DEFAULT_MEDIA_CDN_ORIGIN;
}

/** Cloudflare Image Resizing fallback path — enabled by default. */
function isCfEnabled(): boolean {
  // Enabled by default; set VITE_ENABLE_CF_IMAGE_RESIZE="false" to kill-switch it.
  return import.meta.env.VITE_ENABLE_CF_IMAGE_RESIZE !== "false";
}

/** Precomputed-variant path — enabled by default. */
function isPrecomputedEnabled(): boolean {
  // Enabled by default; set VITE_ENABLE_PRECOMPUTED_VARIANTS="false" to disable.
  return import.meta.env.VITE_ENABLE_PRECOMPUTED_VARIANTS !== "false";
}

/** True when `url` is an absolute URL on the media CDN we can transform. */
function isMediaCdnUrl(url: string): boolean {
  try {
    return new URL(url).origin === mediaCdnOrigin();
  } catch {
    // relative / blob: / data: / malformed → not transformable
    return false;
  }
}

/**
 * Snap a requested display width up to the nearest precomputed ladder rung
 * (`VARIANT_WIDTHS`), so the derived variant key always exists. Requests larger
 * than the largest rung clamp to it.
 */
function nearestVariantWidth(width: number): number {
  // `?? width` keeps the return type `number` under noUncheckedIndexedAccess
  // (computed tuple indexing widens to `number | undefined`); the ladder is
  // non-empty so the final fallback is never actually reached.
  return VARIANT_WIDTHS.find((w) => w >= width) ?? VARIANT_WIDTHS[VARIANT_WIDTHS.length - 1] ?? width;
}

/**
 * Snap a requested width up to the nearest near-lossless rung (logos only).
 * Mirrors {@link nearestVariantWidth} but over the smaller `NEAR_LOSSLESS_WIDTHS`
 * set the job emits `.nl.webp` variants for.
 */
function nearestNearLosslessWidth(width: number): number {
  return (
    NEAR_LOSSLESS_WIDTHS.find((w) => w >= width) ??
    NEAR_LOSSLESS_WIDTHS[NEAR_LOSSLESS_WIDTHS.length - 1] ??
    width
  );
}

interface CdnImageOptions {
  width: number;
  quality?: number;
  /** `nearLossless` serves the crisp `.nl.webp` logo variants (default lossy). */
  profile?: VariantProfile;
}

/**
 * Build a Cloudflare `/cdn-cgi/image` resized URL for a media-CDN image, or the
 * original URL unchanged for any other host (or when the CF path is disabled).
 * This is the fallback transform; `cdnImage` prefers precomputed variants.
 */
function cfTransformUrl(url: string, width: number, quality: number): string {
  if (!isCfEnabled() || !url || !isMediaCdnUrl(url)) return url;
  const opts = `width=${String(width)},quality=${String(quality)},format=auto,fit=scale-down`;
  // Same-zone path form: URL.pathname/search are already percent-encoded, so
  // this avoids double-encoding issues from passing a full URL as the source.
  const { pathname, search } = new URL(url);
  return `${mediaCdnOrigin()}/cdn-cgi/image/${opts}${pathname}${search}`;
}

/**
 * Returns a resized display URL for a media-CDN image. Prefers a precomputed
 * WebP variant (snapped to the nearest ladder width); falls back to a Cloudflare
 * runtime transform when precomputed variants are disabled. Any non-media /
 * non-raster URL is returned unchanged.
 */
export function cdnImage(
  url: string,
  { width, quality = 75, profile = "lossy" }: CdnImageOptions,
): string {
  if (!url) return url;
  if (isPrecomputedEnabled() && isMediaCdnUrl(url) && isRasterUrl(url)) {
    if (profile === "nearLossless") {
      return variantUrlForUrl(url, nearestNearLosslessWidth(width), "nearLossless");
    }
    return variantUrlForUrl(url, nearestVariantWidth(width));
  }
  return cfTransformUrl(url, width, quality);
}

/**
 * Builds a `srcSet` string of resized variants at the given widths. Prefers
 * precomputed variants (widths snapped to the nearest ladder rung, deduped);
 * falls back to Cloudflare runtime transforms. Returns "" (no srcSet) for
 * non-media URLs or when both paths are disabled, so callers can pass
 * `cdnImageSrcSet(...) || undefined`.
 */
export function cdnImageSrcSet(
  url: string,
  widths: number[],
  { quality = 75 }: { quality?: number } = {},
): string {
  if (!url || !isMediaCdnUrl(url)) return "";
  if (isPrecomputedEnabled() && isRasterUrl(url)) {
    const ladderWidths = Array.from(
      new Set(widths.map(nearestVariantWidth)),
    ).sort((a, b) => a - b);
    return variantSrcSet(url, ladderWidths);
  }
  if (!isCfEnabled()) return "";
  return widths
    .map((w) => `${cfTransformUrl(url, w, quality)} ${String(w)}w`)
    .join(", ");
}

/**
 * Everything a `<picture>` needs to serve a media-CDN image as AVIF-first with a
 * WebP fallback: precomputed variant `srcSet`s per format plus the `<img>` src.
 * `avif`/`webp` are omitted when there is nothing to offer (non-media / non-raster
 * / precomputed disabled / nearLossless logo), in which case `imgSrc` is the
 * Cloudflare runtime transform and the caller renders a plain `<img>`.
 */
export interface PictureSources {
  /** srcSet for `<source type="image/avif">`, or undefined when unavailable. */
  avif?: string;
  /** srcSet for `<source type="image/webp">`, or undefined when unavailable. */
  webp?: string;
  /** `<img>` src fallback: nearest single WebP variant, or the CF transform. */
  imgSrc: string;
  /** `sizes` to mirror onto each `<source>` and the `<img>`. */
  sizes?: string;
}

interface CdnPictureOptions {
  /** Candidate display widths; snapped + deduped onto the variant ladder. */
  widths: number[];
  /** The single width used for the `<img>` src fallback. */
  displayWidth: number;
  sizes?: string;
  /** `nearLossless` (logos) has no AVIF twin → returns webp-less, plain `<img>`. */
  profile?: VariantProfile;
}

/**
 * Build {@link PictureSources} for a media-CDN raster image. Prefers precomputed
 * AVIF + WebP variant `srcSet`s (widths snapped to the nearest ladder rung and
 * deduped); for any non-media / non-raster URL, disabled precomputed path, or the
 * `nearLossless` logo profile (WebP-only), it returns just `imgSrc` (a Cloudflare
 * runtime transform / the original) so the caller renders a bare `<img>`.
 */
export function cdnPictureSources(
  url: string,
  { widths, displayWidth, sizes, profile = "lossy" }: CdnPictureOptions,
): PictureSources {
  const precomputed =
    isPrecomputedEnabled() && isMediaCdnUrl(url) && isRasterUrl(url);
  // nearLossless (logos) has no AVIF/WebP srcset story here — fall back to the
  // single-variant `cdnImage` path (which resolves the `.nl.webp` variant).
  if (!precomputed || profile === "nearLossless") {
    return { imgSrc: cdnImage(url, { width: displayWidth, profile }), sizes };
  }
  const ladder = Array.from(new Set(widths.map(nearestVariantWidth))).sort(
    (a, b) => a - b,
  );
  return {
    avif: variantSrcSet(url, ladder, "avif"),
    webp: variantSrcSet(url, ladder, "webp"),
    imgSrc: variantUrlForUrl(url, nearestVariantWidth(displayWidth)),
    sizes,
  };
}

/**
 * The Cloudflare runtime-transform URL for `url` at `width`, ALWAYS (ignoring
 * the precomputed gate). Used by `handleImgVariantError` to recover when a
 * precomputed variant is missing (async job pending / backfill not run). Falls
 * back to the original URL when the CF path is disabled or the URL isn't a
 * media-CDN image.
 */
export function cdnFallbackUrl(url: string, width: number): string {
  return cfTransformUrl(url, width, 75);
}

/**
 * React `onError` handler factory for `<img>` elements pointing at precomputed
 * variants. Recovers when a variant is missing (async job pending, backfill not
 * run, or a just-uploaded image whose variants don't exist yet).
 *
 * Two-stage fallback, so an image ALWAYS resolves to something that exists:
 *   1. Cloudflare runtime transform of the original (`cdnFallbackUrl`).
 *   2. The original URL itself (the raw uploaded bytes), if the transform also
 *      fails or is disabled.
 *
 * Crucially, inside a `<picture>` a matching `<source>` (our AVIF/WebP variant
 * `srcSet`) takes precedence over the `<img>` `src` — so clearing `img.srcset`
 * alone is NOT enough; the browser keeps using the failed `<source>` and the
 * `<img>` renders its `alt` text. We must also remove the sibling `<source>`
 * elements for the fallback `src` to be honored. SSR/hydration-safe: touches no
 * browser globals except the event target's own element, only inside the handler.
 */
export function handleImgVariantError(originalUrl: string) {
  return (event: SyntheticEvent<HTMLImageElement>): void => {
    applyVariantFallback(event.currentTarget, originalUrl);
  };
}

/**
 * Ref-callback twin of {@link handleImgVariantError} for server-rendered images.
 * React attaches `onError` only when it hydrates, so a prerendered `<img>` whose
 * variant already 404'd while the JS was still loading never fires it and stays
 * blank. On mount, an image that finished without pixels
 * (`complete && naturalWidth === 0`) runs the same fallback. Images still
 * loading (or lazy and off-screen) are left to `onError`.
 */
export function imgVariantRecoveryRef(originalUrl: string) {
  return (img: HTMLImageElement | null): void => {
    if (img?.complete && img.naturalWidth === 0 && img.currentSrc) applyVariantFallback(img, originalUrl);
  };
}

function applyVariantFallback(img: HTMLImageElement, originalUrl: string): void {
  const stage = img.dataset.variantFallback;
  if (stage === "original") return; // already at the last resort; stop.

  // Drop any <picture><source> siblings so our <img> src is actually used.
  const parent = img.parentElement;
  if (parent && parent.tagName === "PICTURE") {
    for (const source of Array.from(parent.querySelectorAll("source"))) {
      source.remove();
    }
  }
  img.srcset = "";

  if (!stage) {
    // First failure: try the Cloudflare runtime transform of the original, at
    // the rendered width times the screen's pixel density (capped at 3x) — the
    // bare CSS width looked soft on retina screens. scale-down never upscales.
    const dpr = Math.min(img.ownerDocument.defaultView?.devicePixelRatio ?? 1, 3);
    const fallback = cdnFallbackUrl(originalUrl, img.naturalWidth || Math.round(img.width * dpr) || 900);
    // If CF is disabled/non-media, cdnFallbackUrl returns the original — skip
    // straight to the "original" stage so we don't loop on the same URL.
    img.dataset.variantFallback = fallback === originalUrl ? "original" : "cf";
    img.src = fallback;
    return;
  }
  // stage === "cf": the transform failed too → use the raw original bytes.
  img.dataset.variantFallback = "original";
  img.src = originalUrl;
}
