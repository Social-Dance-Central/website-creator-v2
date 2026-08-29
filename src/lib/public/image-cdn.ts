/**
 * Cloudflare Image Resizing URL helpers for gallery *display* thumbnails.
 *
 * Gallery grids used to load full-resolution originals (~2.5 MB, ~7000px) into
 * small squares. These helpers rewrite the display `src`/`srcSet` to a resized,
 * auto-format (WebP/AVIF) variant served by Cloudflare Image Resizing, while
 * callers keep the original URL for the lightbox — so viewing large and
 * right-click "Save image as" still yield the full-quality original.
 *
 * Only URLs whose origin is the media CDN are transformed. Every other URL
 * (Supabase render URLs, external hosts, `blob:`/`data:` editor previews,
 * relative `/media/…` export paths) is returned unchanged. The transform is
 * enabled by default (Cloudflare Transformations is live on the media zone);
 * set `VITE_ENABLE_CF_IMAGE_RESIZE="false"` to disable it as a kill switch.
 */

const DEFAULT_MEDIA_CDN_ORIGIN = "https://media.socialdancecentral.com";

function mediaCdnOrigin(): string {
  const override = import.meta.env.VITE_MEDIA_CDN_ORIGIN as string | undefined;
  return override?.trim() ? override.trim() : DEFAULT_MEDIA_CDN_ORIGIN;
}

function isEnabled(): boolean {
  // Enabled by default; set VITE_ENABLE_CF_IMAGE_RESIZE="false" to kill-switch it.
  return import.meta.env.VITE_ENABLE_CF_IMAGE_RESIZE !== "false";
}

/** True when `url` is an absolute URL on the media CDN we can run /cdn-cgi/image on. */
function isMediaCdnUrl(url: string): boolean {
  try {
    return new URL(url).origin === mediaCdnOrigin();
  } catch {
    // relative / blob: / data: / malformed → not transformable
    return false;
  }
}

interface CdnImageOptions {
  width: number;
  quality?: number;
}

/**
 * Returns a Cloudflare-resized URL for a media-CDN image, or the original URL
 * unchanged for any other host (or when resizing is disabled).
 */
export function cdnImage(url: string, { width, quality = 75 }: CdnImageOptions): string {
  if (!isEnabled() || !url || !isMediaCdnUrl(url)) return url;
  const opts = `width=${String(width)},quality=${String(quality)},format=auto,fit=scale-down`;
  // Same-zone path form: URL.pathname/search are already percent-encoded, so
  // this avoids double-encoding issues from passing a full URL as the source.
  const { pathname, search } = new URL(url);
  return `${mediaCdnOrigin()}/cdn-cgi/image/${opts}${pathname}${search}`;
}

/**
 * Builds a `srcSet` string of resized variants at the given widths. Returns ""
 * (no srcSet) when resizing is disabled or the URL is not a media-CDN URL, so
 * callers can pass `cdnImageSrcSet(...) || undefined`.
 */
export function cdnImageSrcSet(
  url: string,
  widths: number[],
  { quality = 75 }: { quality?: number } = {},
): string {
  if (!isEnabled() || !url || !isMediaCdnUrl(url)) return "";
  return widths.map((w) => `${cdnImage(url, { width: w, quality })} ${String(w)}w`).join(", ");
}
