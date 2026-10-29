/**
 * @file schedule-poster.ts
 * @description The admin's Instagram export of the event schedule: one poster
 * image per day listing ALL of that day's sessions, in the layout of a printed
 * festival timetable. Editor-only (it is loaded on demand from the Schedule tab's
 * "Instagram export" group), built on the shared canvas primitives in
 * `lib/public/schedule-canvas.ts` (backdrop: the uploaded photo under the share
 * image's scrim, else the theme gradient + glow).
 *
 * LAYOUT (top to bottom):
 *  - header, centred: "SCHEDULE", then the day ("FRIDAY", "FRIDAY 1/2" when split)
 *    and its date in small type;
 *  - a TABLE in plain time order (no category bands): one row per TIME SLOT — a
 *    fixed-width time cell on the left (time range centred both ways) and one
 *    content cell per session in that slot. Sessions that start at the same time
 *    in different rooms share a row, side by side in room order (the public grid's
 *    `groupRows` rule: an all-rooms session always gets its own row), so three
 *    parallel workshops take one row, not three. A cell shows the title, the
 *    artists, a muted "place · track" line (the place only when the schedule has
 *    several rooms or the session its own location) and the category as a
 *    coloured pill tag — on the right of a full-width cell, under the text in a
 *    narrow (shared) one;
 *  - footer: the page logo (or the app name) left, "Powered by Social Dance
 *    Central" with the SDC symbol right.
 *
 * FIT: a poster is EXACTLY width×height. `layoutDayPoster` lays the day out at a
 * scale factor and binary-searches the largest scale (≤ 1, ≥ MIN_SCALE — the
 * readability floor) at which everything fits on one image. If it still does not
 * fit at the floor, the day is split into pages ("FRIDAY 1/2", "2/2", …) in the
 * same style, packed greedily at one common scale. Text never shrinks below
 * the floor and nothing is drawn outside the canvas (long titles, artists and
 * places are clamped to a few lines with an ellipsis).
 *
 * Split like the share image: `layoutDayPoster` is pure (an injected text
 * measurer, no DOM) so it is unit-tested; `renderDayPosters` loads the images
 * and fonts in the preview's document and paints each page to a PNG.
 */
import {
  POWERED_BY_LOGO,
  canvasFont,
  canvasMeasure,
  contain,
  imageSizes,
  loadImage,
  loadLayoutFonts,
  readCanvasTheme,
  renderLayoutToPng,
  resolveCssColor,
  wrapText,
  type CanvasLayout,
  type CanvasOp,
  type CanvasTheme,
  type ImageSize,
  type MeasureText,
} from "@/lib/public/schedule-canvas";
import {
  groupRows,
  rowItemsByRoom,
  rowTime,
  sessionPlace,
  sessionsForDay,
  type PublicSchedule,
  type PublicScheduleCategory,
  type PublicScheduleDay,
  type PublicScheduleSession,
} from "@/lib/public/schedule";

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
  day: PublicScheduleDay;
  /** The day's sessions in schedule order (`sessionsForDay`). */
  sessions: PublicScheduleSession[];
  schedule: PublicSchedule;
  /** A category's pill colour (already resolved); undefined → the theme accent. */
  categoryColor?: (category: PublicScheduleCategory) => string | undefined;
  theme: CanvasTheme;
  /** App / festival name: the footer's left side when there is no logo. */
  eyebrow: string;
  /** Sizes of the images that loaded; missing ones are left out of the layout. */
  images?: Partial<Record<PosterImageKey, ImageSize>>;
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

const PAD = 72;
const CONTENT_W = 1080 - PAD * 2;
/** The time cell's share of the table width. */
const TIME_SHARE = 0.28;
const MONTHS = ["JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE", "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER"];

/** "27 NOVEMBER" for an ISO `YYYY-MM-DD` day date; "" when there is none. */
export function posterDate(iso: string | undefined): string {
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(iso ?? "");
  const month = m ? MONTHS[Number(m[1]) - 1] : undefined;
  return m && month ? `${String(Number(m[2]))} ${month}` : "";
}

/** The sessions sharing one table row (one time slot), in room order. */
export type PosterRow = PublicScheduleSession[];

/**
 * The day's table rows in time order: the public grid's concurrency rule (same
 * start, different rooms share a row; an all-rooms session is alone), each row in
 * room order. Categories do not split the table — they are shown as pills.
 */
export function dayRows(input: PosterInput): PosterRow[] {
  const { rooms } = input.schedule;
  return groupRows(input.sessions, rooms).map((row) => rowItemsByRoom(row, rooms));
}

/** `text` cut to `width` with an ellipsis (unchanged when it already fits). */
function ellipsize(text: string, f: string, width: number, measure: MeasureText): string {
  if (measure(text, f) <= width) return text;
  let out = `${text}…`;
  while (out.length > 2 && measure(out, f) > width) out = `${out.slice(0, -2).trimEnd()}…`;
  return out;
}

/**
 * At most `max` lines; the last one ends in an ellipsis when text was dropped.
 * A line wider than `width` (a single long word in a narrow cell) is cut too.
 */
function clamp(lines: string[], max: number, f: string, width: number, measure: MeasureText): string[] {
  const kept = lines.slice(0, max).map((l) => ellipsize(l, f, width, measure));
  if (lines.length > max) kept[max - 1] = ellipsize(`${lines[max - 1] ?? ""}…`, f, width, measure);
  return kept;
}

interface Metrics {
  s: number;
  /** Scaled integer pixels. */
  m: (n: number) => number;
  measure: MeasureText;
}

function metrics(s: number, measure: MeasureText): Metrics {
  return { s, m: (n) => Math.round(n * s), measure };
}

const TIME_FONT = (k: Metrics, t: CanvasTheme) => canvasFont(800, k.m(34), t.bodyFont);
const TITLE_FONT = (k: Metrics, t: CanvasTheme) => canvasFont(800, k.m(30), t.bodyFont);
const ARTISTS_FONT = (k: Metrics, t: CanvasTheme) => canvasFont(500, k.m(26), t.bodyFont);
const META_FONT = (k: Metrics, t: CanvasTheme) => canvasFont(500, k.m(21), t.bodyFont);
const PILL_FONT = (k: Metrics, t: CanvasTheme) => canvasFont(700, k.m(20), t.bodyFont);

const lineH = (px: number) => Math.round(px * 1.18);
const ROW_GAP = 10;
const CELL_GAP = 10;
const CELL_PAD = 16;
const PILL_H = 36;
const PILL_PAD_X = 16;
const PILL_GAP = 12;

/** The category tag drawn on a cell. */
interface Pill {
  text: string;
  fill: string;
  w: number;
}

/** One session's content cell: wrapped, clamped text and its x / width in the row. */
interface CellPlan {
  session: PublicScheduleSession;
  x: number;
  w: number;
  title: string[];
  artists: string[];
  /** "Place · Track" (either part may be missing; no line when both are). */
  meta: string[];
  pill?: Pill;
  /** The pill sits right of the text (wide cell) rather than under it (narrow cell). */
  pillAside: boolean;
  /** Width of the text lines' column. */
  textW: number;
  /** Height of the text lines alone. */
  textH: number;
  /** Height of the whole block (text, plus the pill when it is under the text), without the cell padding. */
  blockH: number;
}

interface RowPlan {
  height: number;
  time: string[];
  timeW: number;
  cells: CellPlan[];
}

/** Content cells' x and width: the width right of the time cell shared equally, the last cell absorbing rounding. */
function cellSlots(k: Metrics, timeW: number, n: number): { x: number; w: number }[] {
  const gap = k.m(CELL_GAP);
  const start = PAD + timeW + gap;
  const total = PAD + CONTENT_W - start;
  const w = Math.floor((total - gap * (n - 1)) / n);
  return Array.from({ length: n }, (_, i) => {
    const x = start + i * (w + gap);
    return { x, w: i === n - 1 ? PAD + CONTENT_W - x : w };
  });
}

/** The session's category pill (label in the category colour, else the accent); none without a category. */
function pillOf(input: PosterInput, k: Metrics, session: PublicScheduleSession, maxW: number): Pill | undefined {
  const category = session.categoryId ? input.schedule.categories.find((c) => c.id === session.categoryId) : undefined;
  const label = category?.label.trim();
  if (!category || !label) return undefined;
  const f = PILL_FONT(k, input.theme);
  const text = ellipsize(label, f, maxW - k.m(PILL_PAD_X) * 2, k.measure);
  return { text, fill: input.categoryColor?.(category) ?? input.theme.accent, w: Math.round(k.measure(text, f)) + k.m(PILL_PAD_X) * 2 };
}

/** The muted meta line: the place (several rooms or an own location) and the track, dot-separated. */
function metaOf(input: PosterInput, session: PublicScheduleSession): string {
  const { schedule } = input;
  const showPlace = schedule.rooms.length > 1 || Boolean(session.location);
  return [showPlace ? sessionPlace(session, schedule) : "", session.track ?? ""].filter(Boolean).join(" · ");
}

/** Wrap and clamp one session's content cell (title ≤4 lines, artists ≤2, meta 1) and place its pill. */
function planCell(input: PosterInput, k: Metrics, session: PublicScheduleSession, slot: { x: number; w: number }, wide: boolean): CellPlan {
  const { theme } = input;
  const innerW = slot.w - k.m(CELL_PAD) * 2;
  // A wide cell keeps the pill on its right (up to a third of the width); a narrow one stacks it under the text.
  const pill = pillOf(input, k, session, wide ? Math.floor(innerW / 3) : innerW);
  const pillAside = Boolean(pill) && wide;
  const textW = pill && pillAside ? innerW - pill.w - k.m(PILL_GAP) : innerW;
  const title = clamp(wrapText(session.title, textW, TITLE_FONT(k, theme), k.measure), 4, TITLE_FONT(k, theme), textW, k.measure);
  const artists = session.artists.trim()
    ? clamp(wrapText(session.artists, textW, ARTISTS_FONT(k, theme), k.measure), 2, ARTISTS_FONT(k, theme), textW, k.measure)
    : [];
  const metaText = metaOf(input, session);
  const meta = metaText ? clamp(wrapText(metaText, textW, META_FONT(k, theme), k.measure), 1, META_FONT(k, theme), textW, k.measure) : [];
  const textH =
    title.length * lineH(k.m(30)) +
    (artists.length ? k.m(4) + artists.length * lineH(k.m(26)) : 0) +
    (meta.length ? k.m(4) + meta.length * lineH(k.m(21)) : 0);
  const blockH = pill && !pillAside ? textH + k.m(PILL_GAP) + k.m(PILL_H) : Math.max(textH, pill ? k.m(PILL_H) : 0);
  return { session, x: slot.x, w: slot.w, title, artists, meta, pill, pillAside, textW, textH, blockH };
}

/**
 * Wrap and clamp one table row at scale `k.s`: the time cell (the row's shared
 * time) and one content cell per concurrent session; the row is as tall as its
 * tallest cell.
 */
function planRow(input: PosterInput, k: Metrics, row: PosterRow): RowPlan {
  const { theme } = input;
  const timeW = Math.round(CONTENT_W * TIME_SHARE);
  const pad = k.m(CELL_PAD);
  const tf = TIME_FONT(k, theme);
  const time = clamp(wrapText(rowTime({ start: row[0]?.start ?? "", items: row }), timeW - pad * 2, tf, k.measure), 3, tf, timeW - pad * 2, k.measure);
  const slots = cellSlots(k, timeW, Math.max(1, row.length));
  const cells = row.map((session, i) => planCell(input, k, session, slots[i] ?? { x: PAD + timeW, w: 0 }, row.length === 1));
  const timeH = time.length * lineH(k.m(34));
  const height = Math.max(timeH, ...cells.map((c) => c.blockH)) + pad * 2;
  return { height, time, timeW, cells };
}

interface PosterGeometry {
  size: PosterSize;
  /** Top of the header. */
  top: number;
  /** Baseline of the footer text. */
  footerY: number;
  /** The lowest y table content may reach. */
  limit: number;
  /** Footer logo box. */
  logoBox: { w: number; h: number };
  titleFont: number;
}

function geometry(size: PosterSize): PosterGeometry {
  const story = size.height >= 1700;
  const footerY = size.height - (story ? 110 : 64);
  return {
    size,
    top: story ? 120 : 72,
    footerY,
    limit: footerY - 96,
    logoBox: { w: 260, h: 72 },
    titleFont: story ? 112 : 96,
  };
}

/** The header ("SCHEDULE", the day, its date), centred, from `geo.top`. */
function layoutHeader(input: PosterInput, k: Metrics, geo: PosterGeometry, label: string): { ops: CanvasOp[]; bottom: number } {
  const { theme } = input;
  const ops: CanvasOp[] = [];
  const cx = geo.size.width / 2;
  let y = geo.top;
  const fit = (text: string, base: number, weight: number) => {
    let size = k.m(base);
    let f = canvasFont(weight, size, theme.headingFont);
    while (size > k.m(36) && k.measure(text, f) > CONTENT_W) {
      size -= 4;
      f = canvasFont(weight, size, theme.headingFont);
    }
    return { size, f };
  };
  const title = fit("SCHEDULE", geo.titleFont, 800);
  ops.push({ kind: "text", x: cx, y: y + title.size, text: "SCHEDULE", font: title.f, fill: theme.text, align: "center" });
  y += Math.round(title.size * 1.12) + k.m(6);
  const day = fit(label, 64, 800);
  ops.push({ kind: "text", x: cx, y: y + day.size, text: label, font: day.f, fill: theme.accent, align: "center" });
  y += Math.round(day.size * 1.12);
  const date = posterDate(input.day.date);
  if (date) {
    const df = canvasFont(600, k.m(28), theme.bodyFont);
    y += k.m(6);
    ops.push({ kind: "text", x: cx, y: y + k.m(28), text: date, font: df, fill: theme.muted, align: "center" });
    y += lineH(k.m(28));
  }
  return { ops, bottom: y + k.m(36) };
}

/** Height of a page's rows at scale `k.s`. */
function rowsHeight(input: PosterInput, k: Metrics, rows: PosterRow[]): number {
  return rows.reduce((h, row, j) => h + (j > 0 ? k.m(ROW_GAP) : 0) + planRow(input, k, row).height, 0);
}

/** Greedy pagination at scale `k.s`: as many rows per page as fit under the header (always at least one). */
function paginate(input: PosterInput, k: Metrics, rows: PosterRow[], avail: number): PosterRow[][] {
  const pages: PosterRow[][] = [];
  let current: PosterRow[] = [];
  for (const row of rows) {
    const trial = [...current, row];
    if (current.length > 0 && rowsHeight(input, k, trial) > avail) {
      pages.push(current);
      current = [row];
    } else {
      current = trial;
    }
  }
  if (current.length > 0 || pages.length === 0) pages.push(current);
  return pages;
}

/** Paint ops for one page: backdrop, header, table, footer. */
function composePage(
  input: PosterInput, k: Metrics, geo: PosterGeometry, rows: PosterRow[], label: string,
): CanvasLayout {
  const { theme, images = {} } = input;
  const { width, height } = geo.size;
  const header = layoutHeader(input, k, geo, label);
  // Top-aligned: the header sits in the same place on every day's image of the series.
  const headerOps = header.ops;
  let y = header.bottom;
  const ops: CanvasOp[] = [];
  const pad = k.m(CELL_PAD);

  const drawPill = (pill: Pill, x: number, top: number) => {
    const h = k.m(PILL_H);
    ops.push({ kind: "rect", x, y: top, w: pill.w, h, r: h / 2, fill: pill.fill });
    ops.push({ kind: "text", x: x + pill.w / 2, y: top + h / 2 + k.m(7), text: pill.text, font: PILL_FONT(k, theme), fill: "#ffffff", align: "center" });
  };

  rows.forEach((sessions, j) => {
    if (j > 0) y += k.m(ROW_GAP);
    const row = planRow(input, k, sessions);
    // Left: the time cell, its text centred both ways.
    ops.push({ kind: "rect", x: PAD, y, w: row.timeW, h: row.height, r: k.m(14), fill: theme.card, alpha: 0.92 });
    const tf = TIME_FONT(k, theme);
    const tTop = y + (row.height - row.time.length * lineH(k.m(34))) / 2;
    row.time.forEach((l, n) => {
      ops.push({ kind: "text", x: PAD + row.timeW / 2, y: tTop + n * lineH(k.m(34)) + k.m(34) * 0.9, text: l, font: tf, fill: theme.cardText, align: "center" });
    });
    // Right: one content cell per concurrent session, centred text, vertically centred in the row.
    for (const cell of row.cells) {
      ops.push({ kind: "rect", x: cell.x, y, w: cell.w, h: row.height, r: k.m(14), fill: theme.card, alpha: 0.92 });
      const inner = row.height - pad * 2;
      const mid = cell.x + pad + cell.textW / 2;
      let ty: number;
      if (cell.pill && cell.pillAside) {
        // Text column on the left, pill vertically centred on the right.
        ty = y + pad + Math.max(0, (inner - cell.textH) / 2);
        drawPill(cell.pill, cell.x + cell.w - pad - cell.pill.w, y + (row.height - k.m(PILL_H)) / 2);
      } else {
        ty = y + pad + Math.max(0, (inner - cell.blockH) / 2);
      }
      for (const l of cell.title) {
        ops.push({ kind: "text", x: mid, y: ty + k.m(30) * 0.9, text: l, font: TITLE_FONT(k, theme), fill: theme.cardText, align: "center" });
        ty += lineH(k.m(30));
      }
      if (cell.artists.length) {
        ty += k.m(4);
        for (const l of cell.artists) {
          ops.push({ kind: "text", x: mid, y: ty + k.m(26) * 0.9, text: l, font: ARTISTS_FONT(k, theme), fill: theme.cardText, align: "center" });
          ty += lineH(k.m(26));
        }
      }
      if (cell.meta.length) {
        ty += k.m(4);
        for (const l of cell.meta) {
          ops.push({ kind: "text", x: mid, y: ty + k.m(21) * 0.9, text: l, font: META_FONT(k, theme), fill: theme.muted, align: "center" });
          ty += lineH(k.m(21));
        }
      }
      if (cell.pill && !cell.pillAside) drawPill(cell.pill, mid - cell.pill.w / 2, ty + k.m(PILL_GAP));
    }
    y += row.height;
  });

  const backdrop: CanvasOp[] = [];
  if (images.background) {
    backdrop.push({ kind: "image", key: "background", x: 0, y: 0, w: width, h: height });
    // The same graded scrim as the share image: darker where header and footer text sit.
    backdrop.push({ kind: "scrim", x: 0, y: 0, w: width, h: height, color: theme.background, stops: [[0, 0.85], [0.3, 0.6], [0.7, 0.35], [1, 0.8]] });
  } else {
    backdrop.push({ kind: "gradient", x: 0, y: 0, w: width, h: height, from: theme.background, to: theme.gradientEnd });
  }
  backdrop.push({ kind: "glow", x: width / 2, y: geo.top + 120, r: 620, color: theme.glow, alpha: 0.35 });

  // Footer: the logo (or the app name) left, "Powered by Social Dance Central" + symbol right.
  const footerFont = canvasFont(600, 24, theme.bodyFont);
  const footer: CanvasOp[] = [];
  if (images.logo) {
    const box = contain(images.logo, geo.logoBox.w, geo.logoBox.h);
    footer.push({ kind: "image", key: "logo", x: PAD, y: geo.footerY + 8 - box.height, w: box.width, h: box.height });
  } else if (input.eyebrow.trim()) {
    const f = canvasFont(700, 28, theme.headingFont);
    const [first] = clamp(wrapText(input.eyebrow.toUpperCase(), width / 2 - PAD, f, k.measure), 1, f, width / 2 - PAD, k.measure);
    if (first) footer.push({ kind: "text", x: PAD, y: geo.footerY, text: first, font: f, fill: theme.accent, align: "left" });
  }
  const powered = "Powered by Social Dance Central";
  footer.push({ kind: "text", x: width - PAD, y: geo.footerY, text: powered, font: footerFont, fill: theme.muted, align: "right" });
  if (images.poweredBy) {
    const icon = contain(images.poweredBy, 40, 40);
    const x = width - PAD - k.measure(powered, footerFont) - 12 - icon.width;
    footer.push({ kind: "image", key: "poweredBy", x, y: geo.footerY - icon.height + 8, w: icon.width, h: icon.height, alpha: 0.8 });
  }
  return { width, height, ops: [...backdrop, ...headerOps, ...ops, ...footer] };
}

/**
 * Lay out one day as exactly `size`-sized poster page(s). Pure.
 * One page at the largest scale in [MIN_SCALE, 1] that fits; otherwise the
 * fewest pages at MIN_SCALE, re-grown to the largest common scale that keeps
 * that page count.
 */
export function layoutDayPoster(input: PosterInput, measure: MeasureText, size: PosterSize): DayPosterLayout {
  const geo = geometry(size);
  const rows = dayRows(input);
  const base = input.day.label.toUpperCase();
  const avail = (k: Metrics) => geo.limit - layoutHeader(input, k, geo, base).bottom;
  const pagesAt = (s: number) => {
    const k = metrics(s, measure);
    return paginate(input, k, rows, avail(k));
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
  const split = paginate(input, k, rows, avail(k));
  const pages = split.map<PosterPage>((pageRows, index) => {
    const label = split.length > 1 ? `${base} ${String(index + 1)}/${String(split.length)}` : base;
    return { index, count: split.length, label, layout: composePage(input, k, geo, pageRows, label) };
  });
  return { pages, scale };
}

/* ───────────────────────────── rendering ───────────────────────────── */

export interface PosterSources {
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
  /** A category's colour as a CSS colour (may be a `var(...)`); undefined → the theme accent. */
  cssCategoryColor?: (category: PublicScheduleCategory) => string | undefined;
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
  const [logo, background, poweredBy] = await Promise.all([
    loadImage(doc, options.sources.logo),
    loadImage(doc, options.sources.background),
    loadImage(doc, POWERED_BY_LOGO),
  ]);
  const loaded: Partial<Record<PosterImageKey, HTMLImageElement>> = {};
  if (logo) loaded.logo = logo;
  if (background) loaded.background = background;
  if (poweredBy) loaded.poweredBy = poweredBy;
  const sizes = imageSizes(loaded);
  const measure = canvasMeasure(doc);
  const out: PosterImage[] = [];
  for (const day of schedule.days.filter((d) => options.dayIds.includes(d.id))) {
    const input: PosterInput = {
      day,
      sessions: sessionsForDay(schedule.sessions, day.id),
      schedule,
      categoryColor: (c) => {
        const css = options.cssCategoryColor?.(c);
        return css ? resolveCssColor(root, css) : undefined;
      },
      theme,
      eyebrow: options.eyebrow,
      images: sizes,
    };
    // Load the fonts this day draws with, then lay out with the real metrics.
    await loadLayoutFonts(doc, layoutDayPoster(input, measure, size).pages.flatMap((p) => p.layout.ops));
    const { pages } = layoutDayPoster(input, measure, size);
    for (const page of pages) {
      const blob = await renderLayoutToPng(
        doc,
        (m) => (layoutDayPoster(input, m, size).pages[page.index] ?? page).layout,
        loaded,
      );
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
