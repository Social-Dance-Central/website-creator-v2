/**
 * @file perf-sections.ts
 * @description URL-param-driven perf sections for the dev editor harness
 * (`?gallery=<n>` big enhanced gallery, `?carousel=<n>` Image carousel,
 * `?tickettailor=1` below-the-fold TicketTailor embed). Each builder returns null
 * when its param is absent.
 * Dev-only fixture; never imported by product code.
 */

import type { Section } from "@/types";

/**
 * Perf harness: append `?gallery=600` (optionally `&layout=masonry|grid|justified|strip`
 * and `&fit=contain|cover`) to inject a large enhanced-gallery section so the
 * progressive-loading / lazy-image behaviour can be eyeballed in the preview.
 */
export function buildGallerySection(): Section | null {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  const count = Number(params.get("gallery"));
  if (!Number.isFinite(count) || count <= 0) return null;
  const layout = params.get("layout") ?? "masonry";
  const fit = params.get("fit") ?? "contain";
  const images = Array.from({ length: Math.min(count, 5000) }, (_, i) => ({
    url: `https://picsum.photos/seed/g${String(i)}/600/400`,
    altText: `Image ${String(i + 1)}`,
    width: 600,
    height: 400,
  }));
  return {
    id: "section-perf-gallery",
    type: "enhanced_gallery",
    label: "Perf Gallery",
    show: true,
    sort_order: 3,
    layout: "full-width",
    content: {
      enhancedGalleryImages: images,
      enhancedGalleryLayout: layout,
      enhancedGalleryColumns: 4,
      enhancedGalleryImageFit: fit,
      enhancedGalleryGap: "normal",
    },
  } as unknown as Section;
}

/**
 * Perf harness: append `?tickettailor=1` to inject a TicketTailor section below
 * the existing sample sections (so it starts below the fold) — used to eyeball
 * the lazy, scroll-triggered widget-script injection (useInView in
 * TicketTailorSection). Override the embed with `?tt_url=<tickettailor.com URL>`.
 */
export function buildTicketTailorSection(): Section | null {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  if (params.get("tickettailor") == null) return null;
  const ttUrl = params.get("tt_url") ?? "https://www.tickettailor.com/checkout/view-event/id/1234567";
  return {
    id: "section-perf-tickettailor",
    type: "ticket_tailor",
    label: "Tickets",
    show: true,
    sort_order: 98,
    layout: "full-width",
    content: {
      ticketTailorShortcode: `url="${ttUrl}"`,
      ticketTailorAlignment: "center",
    },
  } as unknown as Section;
}

/** Poster-like shapes (width × height) the carousel demo cycles through: tall, 4:5, wide. */
const CAROUSEL_DEMO_SHAPES: readonly (readonly [number, number])[] = [
  [800, 1132],
  [800, 1000],
  [1200, 800],
  [800, 1200],
  [800, 1200],
];

/**
 * Harness: append `?carousel=5` to inject an Image carousel of that many photos (mixed
 * poster shapes) right under the hero. Optional: `&movement=steps|continuous`,
 * `&fit=whole|tiles`, `&shape=portrait|square|landscape`, `&direction=left|right`,
 * `&interval=<seconds>`, `&carousel_layout=full-width|card|card-half`,
 * `&carousel_links=1` (every other photo links to a section) and `&carousel_sizes=0`
 * (photos stored without a pixel size, as imported content can be).
 */
export function buildCarouselSection(): Section | null {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  const count = Number(params.get("carousel"));
  if (!Number.isFinite(count) || count <= 0) return null;
  const withSizes = params.get("carousel_sizes") !== "0";
  const withLinks = params.get("carousel_links") != null;
  const interval = Number(params.get("interval"));
  const layout = params.get("carousel_layout") ?? "full-width";
  const images = Array.from({ length: Math.min(count, 200) }, (_, i) => {
    const [width, height] = CAROUSEL_DEMO_SHAPES[i % CAROUSEL_DEMO_SHAPES.length] ?? [800, 1200];
    return {
      id: `carousel-demo-${String(i)}`,
      url: `https://picsum.photos/seed/carousel${String(i)}/${String(width)}/${String(height)}`,
      altText: `Poster ${String(i + 1)}`,
      ...(withSizes ? { width, height } : {}),
      ...(withLinks && i % 2 === 0 ? { linkType: "scroll-to-section", linkTarget: "section-highlights" } : {}),
    };
  });
  return {
    id: "section-demo-carousel",
    type: "image_carousel",
    label: "Image carousel",
    show: true,
    show_title: false,
    sort_order: 0.5,
    layout,
    ...(layout === "full-width" ? { full_width_inset: "none" } : {}),
    content: {
      carouselImages: images,
      carouselMovement: params.get("movement") ?? undefined,
      carouselImageFit: params.get("fit") ?? undefined,
      carouselTileShape: params.get("shape") ?? undefined,
      carouselDirection: params.get("direction") ?? undefined,
      carouselInterval: Number.isFinite(interval) && interval > 0 ? interval : undefined,
    },
  } as unknown as Section;
}
