/**
 * @file schedule-poster/render.ts
 * @description The poster's DOM side: loads the layout's Google Fonts into the
 * preview's document (`loadLayoutGoogleFonts`, once per family, bounded wait) and
 * `renderDayPosters`, which loads the images and fonts in that document, lays each
 * selected day out ONCE with the real (post-font-load) canvas metrics
 * (`layoutDayPoster`) and paints exactly those pages to PNGs. Editor-only (loaded on demand from the Schedule tab's Instagram
 * export group).
 */
import {
  canvasMeasure,
  imageSizes,
  loadImage,
  loadLayoutFonts,
  paintLayoutToPng,
  readCanvasTheme,
  resolveCssColor,
  POWERED_BY_LOGO,
} from "@/lib/public/schedule-canvas";
import { DEFAULT_POSTER_LAYOUT, type PosterLayout } from "../poster-layout";
import { googleFontsHref, sanitizeFontFamily } from "@/lib/public/google-fonts";
import type { PublicSchedule, PublicScheduleCategory } from "@/lib/public/schedule";
import { POSTER_SIZES, type PosterFormat, type PosterImageKey, type PosterInput } from "./model";
import { layoutDayPoster } from "./fit";

/** Load the layout's Google Fonts into `doc` (once per family), waiting for the stylesheet (bounded). */
export async function loadLayoutGoogleFonts(doc: Document, layout: PosterLayout, timeoutMs = 6000): Promise<void> {
  const families = [layout.fonts.heading, layout.fonts.body].map((f) => (f ? sanitizeFontFamily(f) : "")).filter(Boolean);
  const href = googleFontsHref(Array.from(new Set(families)));
  if (!href || doc.querySelector(`link[data-poster-font="${CSS.escape(href)}"]`)) return;
  const link = doc.createElement("link");
  link.rel = "stylesheet";
  link.href = href;
  link.setAttribute("data-poster-font", href);
  await new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, timeoutMs);
    link.onload = () => { clearTimeout(timer); resolve(); };
    link.onerror = () => { clearTimeout(timer); resolve(); };
    doc.head.appendChild(link);
  });
}

export interface PosterSources {
  /** The export logo, else the page logo (the panel resolves it); absent → the app name. */
  logo?: string;
  /** The admin's uploaded background (`export_background`); absent → theme gradient. */
  background?: string;
}

export interface RenderPostersOptions {
  schedule: PublicSchedule;
  dayIds: readonly string[];
  format: PosterFormat;
  /** The page's themed root (the preview iframe's): theme variables, fonts and the document to draw in. */
  root: HTMLElement;
  /** App / festival name (the footer's left side when there is no logo). */
  eyebrow: string;
  sources: PosterSources;
  /** A category's colour as a CSS colour (may be a `var(...)`); undefined → the site's primary colour. */
  cssCategoryColor?: (category: PublicScheduleCategory) => string | undefined;
  /** The festival's poster layout (`export_layout`); unset = the stock look. */
  layout?: PosterLayout;
  /** The site's language: the date line and the stock "SCHEDULE" title are written in it. */
  language?: string;
}

export interface PosterImage {
  dayId: string;
  /** "FRIDAY" or "FRIDAY 1/2". */
  label: string;
  /** Filename-safe stem, e.g. "friday-1-of-2". */
  slug: string;
  blob: Blob;
  width: number;
  height: number;
}

function slugOf(label: string): string {
  return label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "day";
}

/** Render every selected day (and page) to PNG, drawing in the preview's document so its web fonts are used. */
export async function renderDayPosters(options: RenderPostersOptions): Promise<PosterImage[]> {
  const { schedule, root, format } = options;
  const doc = root.ownerDocument;
  const size = POSTER_SIZES[format];
  const theme = readCanvasTheme(root);
  const layout = options.layout ?? DEFAULT_POSTER_LAYOUT;
  const [logo, background, poweredBy] = await Promise.all([
    loadImage(doc, options.sources.logo),
    loadImage(doc, options.sources.background),
    loadImage(doc, POWERED_BY_LOGO),
    loadLayoutGoogleFonts(doc, layout),
  ]);
  const loaded: Partial<Record<PosterImageKey, HTMLImageElement>> = {};
  if (logo) loaded.logo = logo;
  if (background) loaded.background = background;
  if (poweredBy) loaded.poweredBy = poweredBy;
  const sizes = imageSizes(loaded);
  const out: PosterImage[] = [];
  for (const day of schedule.days.filter((d) => options.dayIds.includes(d.id))) {
    const input: PosterInput = {
      day,
      schedule,
      categoryColor: (c) => {
        const css = options.cssCategoryColor?.(c);
        return css ? resolveCssColor(root, css) : undefined;
      },
      theme,
      eyebrow: options.eyebrow,
      images: sizes,
      layout,
      language: options.language,
    };
    // Which fonts this day draws with: a throwaway draft layout (its measurer is never
    // reused, it may resolve fallback metrics), then load them, then lay out ONCE on a
    // canvas created after the load. WebKit keeps a context's first resolution of a font
    // string, so the page count, the labels and the painting all use these metrics.
    await loadLayoutFonts(doc, layoutDayPoster(input, canvasMeasure(doc), size).pages.flatMap((p) => p.layout.ops));
    const { pages } = layoutDayPoster(input, canvasMeasure(doc), size);
    for (const page of pages) {
      const blob = await paintLayoutToPng(doc, page.layout, loaded);
      out.push({
        dayId: day.id,
        label: page.label,
        slug: slugOf(page.count > 1 ? `${day.label} ${String(page.index + 1)} of ${String(page.count)}` : day.label),
        blob,
        width: size.width,
        height: size.height,
      });
    }
  }
  return out;
}
