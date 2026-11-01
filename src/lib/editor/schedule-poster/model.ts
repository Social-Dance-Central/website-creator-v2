/**
 * @file schedule-poster/model.ts
 * @description The Instagram schedule poster's model: sizes and formats, the layout
 * input (`PosterInput`), the day's table items from the plan shared with the app grid
 * (`dayItems`), the scale metrics (`metrics`), the canvas fonts, the text helpers
 * (`ellipsize`, `clamp`) and the layout's Google Fonts override (`withLayoutFonts`).
 * Pure; the layout engine (`layout.ts`) and the painter (`paint.ts`) build on it.
 * Editor-only.
 */
import { MAX_CANVAS_FONT_WEIGHT, canvasFont, type CanvasLayout, type CanvasTheme, type ImageSize, type MeasureText } from "@/lib/public/schedule-canvas";
import { DEFAULT_POSTER_LAYOUT, type PosterLayout } from "../poster-layout";
import { sanitizeFontFamily } from "@/lib/public/google-fonts";
// Aliased: the editor i18next extractor collects every `t(...)` call under src/lib/editor
// as an editor-catalog key; these are public ui-strings keys, not editor ones.
import { t as uiT } from "@/lib/public/ui-strings";
import {
  type PublicSchedule,
  type PublicScheduleCategory,
  type PublicScheduleDay,
  type PublicScheduleSession,
} from "@/lib/public/schedule";
import { planScheduleDay, type PlannedBlock } from "@/lib/public/schedule-plan";

export type PosterFormat = "story" | "post";

export interface PosterSize {
  width: number;
  height: number;
}

/** Instagram portrait feed post (4:5, the default) and story (9:16). */
export const POSTER_SIZES: Readonly<Record<PosterFormat, PosterSize>> = {
  post: { width: 1080, height: 1350 },
  story: { width: 1080, height: 1920 },
};

/** The readability floor: text is never laid out smaller than this fraction of its base size. */
export const MIN_SCALE = 0.55;

export type PosterImageKey = "logo" | "background" | "poweredBy";

export interface PosterInput {
  /** The day drawn: all of its sessions, in schedule order. */
  day: PublicScheduleDay;
  schedule: PublicSchedule;
  /** A category's pill colour (already resolved); undefined → the site's primary colour (`theme.primary`). */
  categoryColor?: (category: PublicScheduleCategory) => string | undefined;
  theme: CanvasTheme;
  /** App / festival name: the footer's left side when there is no logo. */
  eyebrow: string;
  /** Sizes of the images that loaded; missing ones are left out of the layout. */
  images?: Partial<Record<PosterImageKey, ImageSize>>;
  /** The festival's poster layout (`export_layout`); unset = the stock look. */
  layout?: PosterLayout;
  /** The site's language: the date line and the stock "SCHEDULE" title are written in it (default English). */
  language?: string;
}

/** The input's layout, defaulting to the stock look. */
export const lay = (input: PosterInput): PosterLayout => input.layout ?? DEFAULT_POSTER_LAYOUT;

/** "18:00-19:00" with the layout's separator ("18:00 - 19:00"); other labels untouched. */
export function withSeparator(text: string, separator: string): string {
  return separator === "-" ? text : text.replace(/^(\d{1,2}:\d{2})-(\d{1,2}:\d{2})$/, `$1${separator}$2`);
}

export interface PosterPage {
  /** 0-based. */
  index: number;
  count: number;
  /** "FRIDAY" or "FRIDAY 1/2". */
  label: string;
  layout: CanvasLayout;
}

export interface DayPosterLayout {
  pages: PosterPage[];
  /** The common scale factor the pages were laid out at (1 = full size). */
  scale: number;
}

export const PAD = 72;
export const CONTENT_W = 1080 - PAD * 2;
/**
 * "27 NOVEMBER" for an ISO `YYYY-MM-DD` day date; "" when there is none. In the
 * site's language: "27 DE NOVIEMBRE", "27 DE NOVEMBRE"… (English keeps day-then-month,
 * so the stock posters are unchanged). The date is formatted in UTC, so it never
 * shifts with the admin's time zone.
 */
export function posterDate(iso: string | undefined, language = "en"): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? "");
  if (!m) return "";
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const at = new Date(Date.UTC(year, month - 1, day));
  if (at.getUTCMonth() !== month - 1 || at.getUTCDate() !== day) return "";
  const options: Intl.DateTimeFormatOptions = { day: "numeric", month: "long", timeZone: "UTC" };
  // "en" alone would give "November 27"; the poster has always read "27 NOVEMBER".
  const locale = language.split("-")[0]?.toLowerCase() === "en" ? "en-GB" : language;
  try {
    return new Intl.DateTimeFormat(locale, options).format(at).toLocaleUpperCase(locale);
  } catch {
    // Not a valid language tag: fall back to English.
    return new Intl.DateTimeFormat("en-GB", options).format(at).toUpperCase();
  }
}

/**
 * The header's title line. The stock "SCHEDULE" follows the site's language
 * ("HORARIO"); a title the admin wrote themselves is drawn as written.
 */
export function posterTitle(title: string, language = "en"): string {
  if (title !== DEFAULT_POSTER_LAYOUT.header.title) return title;
  const translated = uiT("posterTitle", language);
  return translated === uiT("posterTitle", "en") ? title : translated.toUpperCase();
}

/** The band group a session belongs to (its category's group label), if the layout has one. */
function groupOf(input: PosterInput, session: PublicScheduleSession): string | undefined {
  const id = session.categoryId;
  if (!id) return undefined;
  return lay(input).bands.groups.find((g) => g.categories.includes(id))?.label;
}

/**
 * A table item: a block of the shared day plan — the table's unit, one time cell on
 * the left spanning its rows, with its track headers — and the band drawn above it
 * where the category group changes.
 */
export interface PosterItem {
  block: PlannedBlock;
  /** Band label above this block (uppercased by the layout when drawn). */
  band?: string;
}

/**
 * The day's blocks in time order, from the plan shared with the app grid: the
 * layout's grid ("blocks": staggered rows chained into blocks; "rows": one row per
 * start, cells fixed to their room's column), track headers (read from any row of a
 * track block, as in the app; a layout may turn them off with `trackHeaders.enabled:
 * false`), pills in the category colour else the site's primary colour (as in the app).
 * Categories do not split the table — they are shown as pills (and bands).
 */
export function dayItems(input: PosterInput): PosterItem[] {
  const L = lay(input);
  const plan = planScheduleDay(input.schedule, input.day.id, {
    grid: L.grid.mode,
    minColumns: L.grid.minColumns,
    categoryColour: input.categoryColor ?? (() => undefined),
    primaryColour: input.theme.primary,
  });
  let group: string | undefined;
  return plan.blocks.map((block) => {
    const item: PosterItem = { block: L.trackHeaders.enabled || !block.tracks ? block : { ...block, tracks: undefined } };
    const label = block.rows.flatMap((row) => row.cells).map((cell) => groupOf(input, cell.session)).find((g) => g !== undefined);
    if (L.bands.groups.length > 0 && label !== undefined && label !== group) {
      item.band = label;
      group = label;
    }
    return item;
  });
}

/** `text` cut to `width` with an ellipsis (unchanged when it already fits). */
export function ellipsize(text: string, f: string, width: number, measure: MeasureText): string {
  if (measure(text, f) <= width) return text;
  let out = `${text}…`;
  while (out.length > 2 && measure(out, f) > width) out = `${out.slice(0, -2).trimEnd()}…`;
  return out;
}

/**
 * At most `max` lines; the last one ends in an ellipsis when text was dropped.
 * A line wider than `width` (a single long word in a narrow cell) is cut too.
 */
export function clamp(lines: string[], max: number, f: string, width: number, measure: MeasureText): string[] {
  const kept = lines.slice(0, max).map((l) => ellipsize(l, f, width, measure));
  if (lines.length > max) kept[max - 1] = ellipsize(`${lines[max - 1] ?? ""}…`, f, width, measure);
  return kept;
}

export interface Metrics {
  s: number;
  /** Scaled integer pixels. */
  m: (n: number) => number;
  measure: MeasureText;
}

export function metrics(s: number, measure: MeasureText): Metrics {
  return { s, m: (n) => Math.round(n * s), measure };
}

/** The time column's default font size at full scale (never above the session title size). */
const DEFAULT_TIME_SIZE = 26;
/** The time font size at full scale: the layout's explicit `timeColumn.size`, else {@link DEFAULT_TIME_SIZE} capped at the title size. */
export const timeSizeOf = (i: PosterInput): number => lay(i).timeColumn.size ?? Math.min(DEFAULT_TIME_SIZE, lay(i).cell.titleSize);
export const TIME_FONT = (k: Metrics, i: PosterInput) => canvasFont(MAX_CANVAS_FONT_WEIGHT, k.m(timeSizeOf(i)), i.theme.bodyFont);
export const TITLE_FONT = (k: Metrics, i: PosterInput) => canvasFont(MAX_CANVAS_FONT_WEIGHT, k.m(lay(i).cell.titleSize), i.theme.bodyFont);
export const ARTISTS_FONT = (k: Metrics, i: PosterInput) => canvasFont(500, k.m(lay(i).cell.artistsSize), i.theme.bodyFont);
export const META_FONT = (k: Metrics, i: PosterInput) => canvasFont(500, k.m(21), i.theme.bodyFont);
export const PILL_FONT = (k: Metrics, i: PosterInput) => canvasFont(700, k.m(20), i.theme.bodyFont);
/** A cell's own time, printed only in a misaligned row (the time cell then shows the row's first start). */
export const CELL_TIME_FONT = (k: Metrics, i: PosterInput) => canvasFont(700, k.m(22), i.theme.bodyFont);
/** A category band's label font (layout `bands.size`, heading family). */
export const BAND_FONT = (k: Metrics, i: PosterInput) => canvasFont(700, k.m(lay(i).bands.size), i.theme.headingFont);
/** A track header's label font (layout `trackHeaders.size`, heading family). */
export const TRACK_FONT = (k: Metrics, i: PosterInput) => canvasFont(700, k.m(lay(i).trackHeaders.size), i.theme.headingFont);

/** Vertical misalignment per minute at full scale (the app grid uses 2px/min on a phone). */
export const STAGGER_PX_PER_MINUTE = 3;

export const lineH = (px: number) => Math.round(px * 1.18);
export const PILL_H = 36;
export const PILL_PAD_X = 16;
export const PILL_GAP = 12;

/** The input with the layout's Google Fonts families (sanitised) in place of the theme's. */
export function withLayoutFonts(input: PosterInput): PosterInput {
  const { fonts } = lay(input);
  const heading = fonts.heading ? sanitizeFontFamily(fonts.heading) : "";
  const body = fonts.body ? sanitizeFontFamily(fonts.body) : "";
  if (!heading && !body) return input;
  return { ...input, theme: { ...input.theme, headingFont: heading || input.theme.headingFont, bodyFont: body || input.theme.bodyFont } };
}
