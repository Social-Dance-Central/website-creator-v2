/**
 * @file server/shared/image-variants.ts
 * @description Pure helpers for the resize-at-upload image-variant pipeline.
 *
 * A worker job (`generate-image-variants`) resizes each uploaded raster image
 * to a fixed ladder of WebP variants stored in R2 under *derivable* keys. The
 * public renderer (`src/lib/public/image-cdn.ts`) uses these helpers to build
 * `src`/`srcset` pointing at those precomputed variants instead of Cloudflare's
 * runtime `/cdn-cgi/image` transforms.
 *
 * This module is deliberately dependency-free and browser-safe (only `URL` and
 * string ops) so it can be imported by BOTH the worker (relative import) and the
 * renderer (via the `@shared/*` alias → collected into exported sites under
 * `src/shared/` through `EXPORT_MANIFEST.sharedRegistryFiles`). Never add a runtime
 * dependency or Node built-in here.
 */

/**
 * The fixed ladder of variant widths (px) the worker produces per raster image.
 * EVERY rung key is always written (so the renderer's fixed-rung requests never
 * 404), but pixels are never upscaled: rungs wider than the original reuse the
 * full-size (origWidth) image. The renderer snaps requested display widths onto
 * this ladder.
 */
export const VARIANT_WIDTHS = [200, 400, 600, 900, 1200, 1600, 2048, 2560, 3840] as const;

/**
 * The small widths for which the job ALSO emits a near-lossless variant
 * (`…__w{n}.nl.webp`). Logos are line-art/text where lossy WebP smears edges;
 * they're small, so a near-lossless copy at these widths bounds storage cost.
 * Intentionally NOT a subset of {@link VARIANT_WIDTHS} — this is a separate,
 * logo-only set (the renderer requests width 400 nl for logos).
 */
export const NEAR_LOSSLESS_WIDTHS = [200, 400, 800] as const;

/**
 * Encode profile for a variant. `lossy` (default) is the photo/hero path;
 * `nearLossless` is the crisp logo path (see {@link variantKeyForKey}).
 */
export type VariantProfile = "lossy" | "nearLossless";

/**
 * Output format for a variant. `webp` (default) is the universally-supported
 * baseline; `avif` is the denser modern format the renderer offers first via a
 * `<picture>` `<source>` (browsers that can't decode it fall through to WebP).
 * AVIF is emitted only for the `lossy` profile — line-art logos keep the crisp
 * `nearLossless` WebP path (see {@link generate-image-variants}).
 */
export type VariantFormat = "webp" | "avif";

/**
 * Version token baked into every variant filename (`…__w{n}.{VERSION}.webp`).
 * Bumping it moves the whole precomputed library to a fresh, cache-cold key
 * namespace so a re-encode with new quality settings is served immediately with
 * NO CDN purge, and old-version keys survive as an onError/rollback safety net
 * until a separate prune pass reclaims them. Producer (worker) and consumer
 * (renderer/exports) both read this constant, so a bump flips them atomically.
 */
export const VARIANT_VERSION = "v2";

/** Raster extensions we process. SVG/GIF are intentionally excluded. */
export const RASTER_EXT = /\.(jpe?g|png|webp)$/i;

/**
 * Matches a generated variant key/URL. Tolerates BOTH the legacy v1 shapes
 * (`…__w{n}.webp`, `…__w{n}.nl.webp`) and the versioned shapes
 * (`…__w{n}.v2.webp`, `…__w{n}.v2.avif`, `…__w{n}.v2.nl.webp`). Backfill
 * correctness depends on this matching every historical shape so a variant is
 * never re-processed as an original.
 *
 * The two optional groups are separated by literal `.`-anchored prefixes
 * (`.v`, `.nl`) with no overlapping quantifiers, so this is linear-time —
 * detect-unsafe-regex flags it as a false positive.
 */
// eslint-disable-next-line security/detect-unsafe-regex
export const VARIANT_SUFFIX = /__w\d+(?:\.v\d+)?(?:\.nl)?\.(?:webp|avif)$/i;

/** True when `key` (an R2 object key) points at a raster image we can resize. */
export function isRasterKey(key: string): boolean {
  return RASTER_EXT.test(key);
}

/**
 * True when `key`/`url` is itself a generated variant (`…__w{n}.webp`). Used to
 * avoid re-processing a variant into a variant-of-a-variant (the variant key
 * ends in `.webp`, so `isRasterKey` alone would accept it).
 */
export function isVariantKey(key: string): boolean {
  return VARIANT_SUFFIX.test(key);
}

/** True when `url`'s pathname points at a raster image we can resize. */
export function isRasterUrl(url: string): boolean {
  try {
    return RASTER_EXT.test(new URL(url).pathname);
  } catch {
    // Relative / blob: / data: / malformed — treat the raw string's tail.
    return RASTER_EXT.test(url.split(/[?#]/)[0] ?? url);
  }
}

/**
 * The variant filename suffix for a width + profile + format. Shape:
 * `__w{w}.{VARIANT_VERSION}{.nl?}.{format}`, e.g.
 *   lossy webp → `__w600.v2.webp`
 *   lossy avif → `__w600.v2.avif`
 *   logo webp  → `__w400.v2.nl.webp`
 */
function variantSuffix(
  width: number,
  profile: VariantProfile,
  format: VariantFormat,
): string {
  const nl = profile === "nearLossless" ? ".nl" : "";
  return `__w${String(width)}.${VARIANT_VERSION}${nl}.${format}`;
}

/**
 * Derive the R2 key of the `{width}` WebP variant for an original object key.
 * The suffix is APPENDED to the full key (extension retained) so two originals
 * that differ only by extension never collide:
 *   `pages/abc/DSC05094.jpg` → `pages/abc/DSC05094.jpg__w600.v2.webp`
 *   `pages/abc/DSC05094.png` → `pages/abc/DSC05094.png__w600.v2.webp`
 * The `avif` format swaps the trailing extension (`.avif`), and the
 * `nearLossless` profile inserts `.nl` before it (crisp logos):
 *   `pages/abc/DSC05094.jpg` (avif) → `pages/abc/DSC05094.jpg__w600.v2.avif`
 *   `uploads/logo.png` → `uploads/logo.png__w400.v2.nl.webp`
 */
export function variantKeyForKey(
  originalKey: string,
  width: number,
  profile: VariantProfile = "lossy",
  format: VariantFormat = "webp",
): string {
  return `${originalKey}${variantSuffix(width, profile, format)}`;
}

/**
 * Pure URL transform: append the `{width}` variant suffix to a public media
 * URL's pathname (extension retained, mirroring {@link variantKeyForKey}),
 * preserving origin and query string. Non-parseable strings and non-raster URLs
 * are returned unchanged. The `nearLossless` profile inserts `.nl`, and the
 * `avif` format swaps the trailing extension:
 *   `.../DSC05094.jpg?v=2` → `.../DSC05094.jpg__w600.v2.webp?v=2`
 *   `.../DSC05094.jpg` (avif) → `.../DSC05094.jpg__w600.v2.avif`
 */
export function variantUrlForUrl(
  originalUrl: string,
  width: number,
  profile: VariantProfile = "lossy",
  format: VariantFormat = "webp",
): string {
  let parsed: URL;
  try {
    parsed = new URL(originalUrl);
  } catch {
    return originalUrl;
  }
  if (!RASTER_EXT.test(parsed.pathname)) return originalUrl;
  parsed.pathname = `${parsed.pathname}${variantSuffix(width, profile, format)}`;
  return parsed.toString();
}

/**
 * The WebP quality the job encodes a lossy rung at: the large hero-only rungs
 * (2560 / 3840) get 90 for near-original fidelity on 4K/retina; every other rung
 * gets 85. Pure so both the job and tests agree on the ladder→quality mapping.
 */
export function webpQualityForWidth(width: number): number {
  return width >= 2560 ? 90 : 85;
}

/**
 * The AVIF quality the job encodes a lossy rung at. Tuned against Cloudflare
 * Images (format=auto AVIF q85) on real photos: q70 + sharpen 0.4 measures
 * BETTER than Cloudflare (dssim) at ~Cloudflare's file size, so exported images
 * never look worse than the CF runtime transform they replace. The large
 * hero-only rungs (2560 / 3840) get 78 for 4K/retina fidelity. Pure so job +
 * tests agree. See .context/img-quality/ for the verification harness.
 */
export function avifQualityForWidth(width: number): number {
  return width >= 2560 ? 78 : 70;
}

/**
 * Build a `srcset` string of precomputed variant URLs at the given widths:
 *   `"{url} {w}w, …"`. `format` selects the WebP (default) or AVIF variant keys,
 * so a `<picture>` can offer both. Returns "" for non-raster / non-parseable
 * URLs so callers can pass `variantSrcSet(...) || undefined`.
 */
export function variantSrcSet(
  originalUrl: string,
  widths: readonly number[],
  format: VariantFormat = "webp",
): string {
  if (!isRasterUrl(originalUrl)) return "";
  return widths
    .map((w) => `${variantUrlForUrl(originalUrl, w, "lossy", format)} ${String(w)}w`)
    .join(", ");
}
