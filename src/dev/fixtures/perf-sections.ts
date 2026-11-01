/**
 * @file perf-sections.ts
 * @description URL-param-driven perf sections for the dev editor harness
 * (`?gallery=<n>` big enhanced gallery, `?tickettailor=1` below-the-fold
 * TicketTailor embed). Each builder returns null when its param is absent.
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
