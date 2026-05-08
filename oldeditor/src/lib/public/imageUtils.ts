/**
 * Image URL utilities for thumbnail generation.
 *
 * Converts Supabase storage URLs to the render/image transform API
 * for on-the-fly thumbnail generation. Local `/media/` paths are mapped
 * to pre-generated thumbnails at `/media/t/`.
 */

/**
 * Convert an image URL to a thumbnail URL.
 *
 * - Local `/media/` paths  → `/media/t/` pre-generated thumbnails
 * - Other URLs (including Supabase) → returned unchanged
 */
export function getThumbUrl(url: string): string {
  if (!url) return '';

  // Local exported media → use pre-generated thumbnail
  if (url.startsWith('/media/') && !url.startsWith('/media/t/')) {
    return '/media/t/' + url.slice('/media/'.length);
  }

  return url;
}
