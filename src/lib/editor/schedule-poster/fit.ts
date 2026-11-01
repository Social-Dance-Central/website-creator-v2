/**
 * @file schedule-poster/fit.ts
 * @description `layoutDayPoster`: lays one day out as exactly `size`-sized poster
 * page(s). Pure (an injected text measurer, no DOM) so it is unit-tested. One page at
 * the largest scale in [MIN_SCALE, 1] that fits; otherwise the fewest pages at
 * MIN_SCALE, re-grown to the largest common scale that keeps that page count (a
 * 12-step binary search over the pagination), then each page composed into paint ops.
 * Editor-only.
 */
import type { MeasureText } from "@/lib/public/schedule-canvas";
import { MIN_SCALE, dayItems, lay, metrics, withLayoutFonts, type DayPosterLayout, type Metrics, type PosterInput, type PosterPage, type PosterSize } from "./model";
import { paginate } from "./layout";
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
    return paginate(input, k, items, avail(k));
  };

  const floorCount = pagesAt(MIN_SCALE).length;
  // Largest scale (to 3 decimals) at which the page count stays at the floor's.
  let scale = MIN_SCALE;
  if (pagesAt(1).length <= floorCount) {
    scale = 1;
  } else {
    let lo = MIN_SCALE;
    let hi = 1;
    for (let i = 0; i < 12; i++) {
      const mid = (lo + hi) / 2;
      if (pagesAt(mid).length <= floorCount) lo = mid;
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
