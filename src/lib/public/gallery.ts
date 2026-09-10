/**
 * @file gallery.ts
 * @description The shared gallery-image normalizer for the public gallery renderers.
 * Extracted from the byte-identical `normalizeImages` copies in GallerySection and
 * EnhancedGallerySection. Accepts strings or partial objects and returns fully-shaped
 * `GalleryImage`s (with a generated alt-text fallback). Pure, export-safe (src/lib/public).
 * NB: the editor-side gallery editors intentionally keep their own normalizer — it writes
 * different alt-text/caption defaults into saved content, so it is NOT consolidated here.
 */

import type { GalleryImage } from "@/types";

/** Coerce a loose images array (strings or partial objects) into `GalleryImage[]`. */
export function normalizeGalleryImages(images: unknown[]): GalleryImage[] {
  return images.map((img, index) => {
    if (typeof img === "string") {
      return { url: img, altText: `Gallery image ${String(index + 1)}` };
    }
    // Not `img as Record<...>`: a stored `null` entry would make the reads below throw
    // and take the whole page down. A non-object entry degrades to an empty image, which
    // is what a numeric/boolean entry already did.
    const obj: Record<string, unknown> =
      typeof img === "object" && img !== null ? (img as Record<string, unknown>) : {};
    return {
      url: typeof obj.url === "string" ? obj.url : "",
      altText:
        typeof obj.altText === "string"
          ? obj.altText
          : `Gallery image ${String(index + 1)}`,
      caption: typeof obj.caption === "string" ? obj.caption : undefined,
      width: typeof obj.width === "number" ? obj.width : undefined,
      height: typeof obj.height === "number" ? obj.height : undefined,
    };
  });
}
