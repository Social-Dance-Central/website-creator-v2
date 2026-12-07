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
import { tf } from "./ui-strings";

/**
 * Coerce a loose images array (strings or partial objects) into `GalleryImage[]`. An image
 * without alt text gets "Gallery image N" in the page language `lang` (ui-strings).
 */
export function normalizeGalleryImages(images: unknown[], lang?: string): GalleryImage[] {
  const fallbackAlt = (index: number) => tf("chromeGalleryImage", lang, { n: index + 1 });
  return images.map((img, index) => {
    if (typeof img === "string") {
      return { url: img, altText: fallbackAlt(index) };
    }
    // Not `img as Record<...>`: a stored `null` entry would make the reads below throw
    // and take the whole page down. A non-object entry degrades to an empty image, which
    // is what a numeric/boolean entry already did.
    const obj: Record<string, unknown> =
      typeof img === "object" && img !== null ? (img as Record<string, unknown>) : {};
    return {
      url: typeof obj.url === "string" ? obj.url : "",
      altText: typeof obj.altText === "string" ? obj.altText : fallbackAlt(index),
      caption: typeof obj.caption === "string" ? obj.caption : undefined,
      description: typeof obj.description === "string" ? obj.description : undefined,
      videoUrl: typeof obj.videoUrl === "string" && obj.videoUrl ? obj.videoUrl : undefined,
      width: typeof obj.width === "number" ? obj.width : undefined,
      height: typeof obj.height === "number" ? obj.height : undefined,
    };
  });
}

/**
 * Start downloading an image ahead of its display (a thumbnail about to be opened, the
 * lightbox's neighbours). `seen` is the caller's own set, so each URL is requested once.
 * Browser only: call it from an effect or an event handler, never during render.
 */
export function preloadGalleryImage(url: string, seen: Set<string>): void {
  if (!url || seen.has(url)) return;
  seen.add(url);
  const img = new Image();
  img.src = url;
}

/**
 * Split gallery images into `columns` masonry columns, returning each column's
 * indices into `images`. Each image goes to the currently shortest column (ties →
 * leftmost), using its height-per-unit-width from the known dimensions (unknown →
 * square, which is also what the renderer reserves). `square` forces every item to
 * 1:1 (cover mode), which degenerates to plain round-robin. Deterministic and
 * prefix-stable: appending images never moves an already-placed one, so the
 * progressive window can grow without reshuffling.
 */
export function distributeMasonryColumns(
  images: GalleryImage[],
  columns: number,
  square: boolean,
): number[][] {
  const count = Math.max(1, columns);
  const cols: number[][] = Array.from({ length: count }, () => []);
  const heights: number[] = Array.from({ length: count }, () => 0);
  images.forEach((image, index) => {
    let target = 0;
    for (let c = 1; c < count; c++) {
      if ((heights[c] ?? 0) < (heights[target] ?? 0)) target = c;
    }
    cols[target]?.push(index);
    const ratio = !square && image.width && image.height ? image.height / image.width : 1;
    heights[target] = (heights[target] ?? 0) + ratio;
  });
  return cols;
}
