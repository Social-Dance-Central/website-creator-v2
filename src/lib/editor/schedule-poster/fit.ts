/**
 * @file schedule-poster/fit.ts
 * @description `layoutDayPoster`: lays one day out as exactly `size`-sized poster
 * page(s). Pure (an injected text measurer, no DOM) so it is unit-tested. One page at
 * the largest scale in [MIN_SCALE, 1] that fits; otherwise the fewest pages at
 * MIN_SCALE, re-grown to the largest common scale that keeps that page count (a
 * 12-step binary search over the pagination), then each page composed into paint ops.
 * A scale "fits" only when no page's table is taller than the space under its header
 * (a block taller than a page is split at row boundaries by `paginate`), so a long
 * chained staggered block is never painted past the footer or off the canvas.
 * Editor-only.
 */
import type { MeasureText } from "@/lib/public/schedule-canvas";
import { MIN_SCALE, dayItems, lay, metrics, withLayoutFonts, type DayPosterLayout, type Metrics, type PosterInput, type PosterPage, type PosterSize } from "./model";
import { overflows, paginate } from "./layout";
import { composePage, geometry, layoutHeader } from "./paint";

/**
 * Lay out one day as exactly `size`-sized poster page(s). Pure.
 * One page at the largest scale in [MIN_SCALE, 1] that fits; otherwise the
 * fewest pages at MIN_SCALE, re-grown to the largest common scale that keeps
 * that page count.
 */
export function layoutDayPoster(raw: PosterInput, measure: MeasureText, size: PosterSize): DayPosterLayout {
  const input = withLayoutFonts(raw);
  const L = lay(input);
  const geo = geometry(size, !L.footer.logos ? "none" : input.images?.logo ? "logo" : "name");
  const items = dayItems(input);
  const base = input.day.label;
  const avail = (k: Metrics) => geo.limit - layoutHeader(input, k, geo, base).bottom;
  const pagesAt = (s: number) => {
    const k = metrics(s, measure);
    const pages = paginate(input, k, items, avail(k));
    return { count: pages.length, over: overflows(input, k, pages, avail(k)) };
  };

  const floor = pagesAt(MIN_SCALE);
  // A scale fits when it needs no more pages than the floor AND no page's table runs past
  // the space under its header: a tall block is split over pages, so only a row taller
  // than a page can overflow, and then the floor (the smallest scale) is the best there is.
  const fits = (s: number) => {
    const at = pagesAt(s);
    return at.count <= floor.count && !at.over;
  };
  // Largest scale (to 3 decimals) at which the day still fits in the floor's page count.
  let scale = MIN_SCALE;
  if (floor.over) {
    scale = MIN_SCALE;
  } else if (fits(1)) {
    scale = 1;
  } else {
    let lo = MIN_SCALE;
    let hi = 1;
    for (let i = 0; i < 12; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) lo = mid;
      else hi = mid;
    }
    scale = Math.floor(lo * 1000) / 1000;
  }
  const k = metrics(scale, measure);
  const split = paginate(input, k, items, avail(k));
  const pages = split.map<PosterPage>((pageItems, index) => {
    const label = split.length > 1 ? `${base} ${String(index + 1)}/${String(split.length)}` : base;
    return { index, count: split.length, label: label.toUpperCase(), layout: composePage(input, k, geo, pageItems, label) };
  });
  return { pages, scale };
}
