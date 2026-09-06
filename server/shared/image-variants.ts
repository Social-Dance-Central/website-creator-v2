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
 * `src/shared/` by file-collector's SHARED_REGISTRY_FILES). Never add a runtime
 * dependency or Node built-in here.
 */

/**
 * The fixed ladder of variant widths (px) the worker produces per raster image.
 * EVERY rung key is always written (so the renderer's fixed-rung requests never
 * 404), but pixels are never upscaled: rungs wider than the original reuse the
 * full-size (origWidth) image. The renderer snaps requested display widths onto
 * this ladder.
 */
export const VARIANT_WIDTHS = [200, 400, 600, 900, 1200, 1600, 2048] as const;

/** Raster extensions we process. SVG/GIF are intentionally excluded. */
export const RASTER_EXT = /\.(jpe?g|png|webp)$/i;

/** Matches a generated variant key/URL (`…__w{n}.webp`). */
export const VARIANT_SUFFIX = /__w\d+\.webp$/i;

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
 * Derive the R2 key of the `{width}` WebP variant for an original object key.
 * The suffix is APPENDED to the full key (extension retained) so two originals
 * that differ only by extension never collide:
 *   `pages/abc/DSC05094.jpg` → `pages/abc/DSC05094.jpg__w600.webp`
 *   `pages/abc/DSC05094.png` → `pages/abc/DSC05094.png__w600.webp`
 */
export function variantKeyForKey(originalKey: string, width: number): string {
  return `${originalKey}__w${String(width)}.webp`;
}

/**
 * Pure URL transform: append the `{width}` variant suffix to a public media
 * URL's pathname (extension retained, mirroring {@link variantKeyForKey}),
 * preserving origin and query string. Non-parseable strings and non-raster URLs
 * are returned unchanged.
 *   `.../DSC05094.jpg?v=2` → `.../DSC05094.jpg__w600.webp?v=2`
 */
export function variantUrlForUrl(originalUrl: string, width: number): string {
  let parsed: URL;
  try {
    parsed = new URL(originalUrl);
  } catch {
    return originalUrl;
  }
  if (!RASTER_EXT.test(parsed.pathname)) return originalUrl;
  parsed.pathname = `${parsed.pathname}__w${String(width)}.webp`;
  return parsed.toString();
}

/**
 * Build a `srcset` string of precomputed variant URLs at the given widths:
 *   `"{url} {w}w, …"`. Returns "" for non-raster / non-parseable URLs so callers
 * can pass `variantSrcSet(...) || undefined`.
 */
export function variantSrcSet(originalUrl: string, widths: readonly number[]): string {
  if (!isRasterUrl(originalUrl)) return "";
  return widths
    .map((w) => `${variantUrlForUrl(originalUrl, w)} ${String(w)}w`)
    .join(", ");
}
