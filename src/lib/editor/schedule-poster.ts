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
 *    content cell per session in that slot (see "Staggered rows" below for how a
 *    slot can span several rows). Sessions that start at the same time
 *    in different rooms share a row, side by side in room order (an all-rooms
 *    session always gets its own row), so three parallel workshops take one row,
 *    not three. As in the app grid, a session
 *    starting less than 30 min into a row whose sessions are still running joins
 *    it too (`ROW_STAGGER_MAX_MINUTES`): its cell starts lower by the gap, a cell
 *    that ends before the row's latest end stops higher (3px per minute at full
 *    scale), and every cell of such a row prints its own time under the artists.
 *    The time column of such a block is split into one segment per start time,
 *    each from where its cells begin to the next start — a timeline legend —
 *    instead of one time per row.
 *    A cell shows the title, the artists, a muted "place · track" line (the place
 *    only when the schedule has several rooms or the session its own location)
 *    and the category as a coloured pill tag — on the right of a full-width cell,
 *    under the text in a narrow (shared) one;
 *  - footer: the export logo (`export_logo`, else the page logo; full size, ~30% of
 *    the width, as in the app header; or the app name) left, the Social Dance
 *    Central logo — the one in the app's footer — right.
 *
 * FIT: a poster is EXACTLY width×height. `layoutDayPoster` lays the day out at a
 * scale factor and binary-searches the largest scale (≤ 1, ≥ MIN_SCALE — the
 * readability floor) at which everything fits on one image. If it still does not
 * fit at the floor, the day is split into pages ("FRIDAY 1/2", "2/2", …) in the
 * same style, packed greedily at one common scale. Text never shrinks below
 * the floor and nothing is drawn outside the canvas (long titles, artists and
 * places are clamped to a few lines with an ellipsis).
 *
 * The table's rules (rows, blocks, columns, offsets, capped end gaps, rises, own
 * times, track headers, pill colours) come from the plan shared with the app grid
 * (`lib/public/schedule-plan.ts`, minutes → pixels here); bands, cells and text
 * fitting are the poster's own.
 *
 * Split like the share image: `layoutDayPoster` is pure (an injected text
 * measurer, no DOM) so it is unit-tested; `renderDayPosters` loads the images
 * and fonts in the preview's document and paints each page to a PNG.
 */
import {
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
  POWERED_BY_LOGO,
} from "@/lib/public/schedule-canvas";
import { DEFAULT_POSTER_LAYOUT, type PosterLayout } from "./poster-layout";
import { googleFontsHref, sanitizeFontFamily } from "@/lib/public/google-fonts";
import {
  sessionPlace,
  sessionTime,
  type PublicSchedule,
  type PublicScheduleCategory,
  type PublicScheduleDay,
  type PublicScheduleSession,
} from "@/lib/public/schedule";
import { planScheduleDay, type PlannedBlock, type PlannedCell, type PlannedRow } from "@/lib/public/schedule-plan";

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

/** The Social Dance Central logo's box (bottom right, as in the app's footer): about its proportion (h-7 on a phone) scaled to the poster. */
const SDC_LOGO_BOX = { w: 240, h: 96 };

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
}

/** The input's layout, defaulting to the stock look. */
const lay = (input: PosterInput): PosterLayout => input.layout ?? DEFAULT_POSTER_LAYOUT;

/** "18:00-19:00" with the layout's separator ("18:00 - 19:00"); other labels untouched. */
function withSeparator(text: string, separator: string): string {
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

const PAD = 72;
const CONTENT_W = 1080 - PAD * 2;
const MONTHS = ["JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE", "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER"];

/** "27 NOVEMBER" for an ISO `YYYY-MM-DD` day date; "" when there is none. */
export function posterDate(iso: string | undefined): string {
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(iso ?? "");
  const month = m ? MONTHS[Number(m[1]) - 1] : undefined;
  return m && month ? `${String(Number(m[2]))} ${month}` : "";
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

/** The time column's default font size at full scale (never above the session title size). */
const DEFAULT_TIME_SIZE = 26;
/** The time font size at full scale: the layout's explicit `timeColumn.size`, else {@link DEFAULT_TIME_SIZE} capped at the title size. */
const timeSizeOf = (i: PosterInput): number => lay(i).timeColumn.size ?? Math.min(DEFAULT_TIME_SIZE, lay(i).cell.titleSize);
const TIME_FONT = (k: Metrics, i: PosterInput) => canvasFont(800, k.m(timeSizeOf(i)), i.theme.bodyFont);
const TITLE_FONT = (k: Metrics, i: PosterInput) => canvasFont(800, k.m(lay(i).cell.titleSize), i.theme.bodyFont);
const ARTISTS_FONT = (k: Metrics, i: PosterInput) => canvasFont(500, k.m(lay(i).cell.artistsSize), i.theme.bodyFont);
const META_FONT = (k: Metrics, i: PosterInput) => canvasFont(500, k.m(21), i.theme.bodyFont);
const PILL_FONT = (k: Metrics, i: PosterInput) => canvasFont(700, k.m(20), i.theme.bodyFont);
/** A cell's own time, printed only in a misaligned row (the time cell then shows the row's first start). */
const CELL_TIME_FONT = (k: Metrics, i: PosterInput) => canvasFont(700, k.m(22), i.theme.bodyFont);
/** A category band's label font (layout `bands.size`, heading family). */
const BAND_FONT = (k: Metrics, i: PosterInput) => canvasFont(700, k.m(lay(i).bands.size), i.theme.headingFont);
/** A track header's label font (layout `trackHeaders.size`, heading family). */
const TRACK_FONT = (k: Metrics, i: PosterInput) => canvasFont(700, k.m(lay(i).trackHeaders.size), i.theme.headingFont);

/** A time range ("21:00-22:00", "21:00 - 22:00") → its start, separator and end. */
const TIME_RANGE = /^(\d{1,2}:\d{2})\s*([^\d\s]{1,5})\s*(\d{1,2}:\d{2})$/;
/** An auto time column is never narrower than this share of the table width… */
const AUTO_TIME_MIN = 0.09;
/** …nor wider than this (the former fixed default; a longer label is wrapped or cut). */
const AUTO_TIME_MAX = 0.28;

/** The time labels the day's time column can draw: a lone row's time, else each block's distinct starts. */
function timeLabels(input: PosterInput): string[] {
  const labels = new Set<string>();
  for (const { block } of dayItems(input)) {
    const starts = block.single ? [] : block.rows.flatMap((row) => row.cells.map((cell) => cell.session.start)).filter((s): s is string => Boolean(s));
    if (starts.length === 0) labels.add(block.time);
    for (const start of starts) labels.add(start);
  }
  return [...labels].filter(Boolean);
}

const timeLabelCache = new WeakMap<PosterInput, string[]>();
const timeWidthCache = new WeakMap<Metrics, WeakMap<PosterInput, number>>();

/**
 * The time column's width. An explicit `timeColumn.width` is that share of the table.
 * Otherwise (auto) it is as narrow as the day's time labels allow: the widest line any
 * label draws once a range is stacked on two lines ("21:00-" / "22:00") and a word label
 * ("After class") is wrapped to at most two, plus the cell padding on both sides,
 * between {@link AUTO_TIME_MIN} and {@link AUTO_TIME_MAX} of the table — the rest goes to the sessions.
 */
function timeColumnWidth(k: Metrics, input: PosterInput): number {
  const L = lay(input);
  if (L.timeColumn.width !== undefined) return Math.round(CONTENT_W * L.timeColumn.width);
  let perInput = timeWidthCache.get(k);
  if (!perInput) timeWidthCache.set(k, perInput = new WeakMap());
  const cached = perInput.get(input);
  if (cached !== undefined) return cached;
  let labels = timeLabelCache.get(input);
  if (!labels) timeLabelCache.set(input, labels = timeLabels(input));
  const f = TIME_FONT(k, input);
  let widest = 0;
  for (const label of labels) {
    const text = withSeparator(label, L.timeColumn.separator);
    const range = TIME_RANGE.exec(text);
    if (range) {
      widest = Math.max(widest, k.measure(`${range[1] ?? ""}${range[2] ?? ""}`, f), k.measure(range[3] ?? "", f));
      continue;
    }
    // The narrowest width that still wraps the label to two lines.
    let lo = Math.max(0, ...text.split(/\s+/).map((w) => k.measure(w, f)));
    let hi = Math.max(lo, k.measure(text, f));
    if (wrapText(text, lo, f, k.measure).length > 2) {
      while (hi - lo > 1) {
        const mid = (lo + hi) / 2;
        if (wrapText(text, mid, f, k.measure).length <= 2) hi = mid;
        else lo = mid;
      }
      lo = hi;
    }
    widest = Math.max(widest, lo);
  }
  const width = Math.min(Math.round(CONTENT_W * AUTO_TIME_MAX), Math.max(Math.round(CONTENT_W * AUTO_TIME_MIN), Math.ceil(widest) + k.m(L.cell.padding) * 2 + 1));
  perInput.set(input, width);
  return width;
}

/**
 * One time label as lines: a range stacks start over end when the column is auto (the
 * narrowest form) or the range does not fit on one line; any other label wraps by words.
 */
function timeLines(text: string, auto: boolean, width: number, f: string, measure: MeasureText): string[] {
  const range = TIME_RANGE.exec(text);
  if (range && (auto || measure(text, f) > width)) return clamp([`${range[1] ?? ""}${range[2] ?? ""}`, range[3] ?? ""], 2, f, width, measure);
  return clamp(wrapText(text, width, f, measure), 3, f, width, measure);
}

/** The layout's spacing at scale `k.s`. */
function spacing(k: Metrics, input: PosterInput) {
  const L = lay(input);
  return {
    rowGap: k.m(L.grid.rowGap),
    cellGap: k.m(L.grid.cellGap),
    pad: k.m(L.cell.padding),
    radius: k.m(L.cell.radius),
    timeW: timeColumnWidth(k, input),
    bandH: k.m(L.bands.size * 1.5 + 16),
    trackH: k.m(L.trackHeaders.size * 1.4 + 10),
  };
}
/** Vertical misalignment per minute at full scale (the app grid uses 2px/min on a phone). */
const STAGGER_PX_PER_MINUTE = 3;

const lineH = (px: number) => Math.round(px * 1.18);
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
  /** The session's own time, only in a misaligned row (starts/ends differ). */
  time: string[];
  /** "Place · Track" (either part may be missing; no line when both are). */
  meta: string[];
  /** Pixels the cell starts below the row top (a later start) / stops above the row bottom (an earlier end). */
  top: number;
  bottom: number;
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
  /** Top of the row within its block (a chained row rises into the one above by their overlap). */
  y: number;
  height: number;
  cells: CellPlan[];
}

/** One segment of a block's time column: its text, from `y` for `h` pixels (block-relative). */
interface TimeMark {
  y: number;
  h: number;
  lines: string[];
}

interface BlockPlan {
  height: number;
  timeW: number;
  marks: TimeMark[];
  rows: RowPlan[];
}



/** Content cells' x and width: the width right of the time cell shared equally, the last cell absorbing rounding. */
function cellSlots(gap: number, timeW: number, n: number): { x: number; w: number }[] {
  const start = PAD + timeW + gap;
  const total = PAD + CONTENT_W - start;
  const w = Math.floor((total - gap * (n - 1)) / n);
  return Array.from({ length: n }, (_, i) => {
    const x = start + i * (w + gap);
    return { x, w: i === n - 1 ? PAD + CONTENT_W - x : w };
  });
}

/** The session's category pill (label in the plan's colour: the category's, else the site's primary); none without a category. */
function pillOf(input: PosterInput, k: Metrics, cell: PlannedCell, maxW: number): Pill | undefined {
  const { session } = cell;
  const category = session.categoryId ? input.schedule.categories.find((c) => c.id === session.categoryId) : undefined;
  const label = category?.label.trim();
  if (!category || !label) return undefined;
  const f = PILL_FONT(k, input);
  const text = ellipsize(label, f, maxW - k.m(PILL_PAD_X) * 2, k.measure);
  return { text, fill: cell.colour, w: Math.round(k.measure(text, f)) + k.m(PILL_PAD_X) * 2 };
}

/** The muted meta line: the place (several rooms or an own location) and the track, dot-separated. */
function metaOf(input: PosterInput, session: PublicScheduleSession): string {
  const { schedule } = input;
  const { cell } = lay(input);
  const showPlace = cell.showPlace && (schedule.rooms.length > 1 || Boolean(session.location));
  return [showPlace ? sessionPlace(session, schedule) : "", cell.showTrack ? session.track ?? "" : ""].filter(Boolean).join(" · ");
}

/** Wrap and clamp one session's content cell (title ≤4 lines, artists ≤2, own time 1, meta 1) and place its pill. */
function planCell(
  input: PosterInput,
  k: Metrics,
  planned: PlannedCell,
  slot: { x: number; w: number },
  wide: boolean,
  edges: { top: number; bottom: number; ownTime: boolean } = { top: 0, bottom: 0, ownTime: false },
): CellPlan {
  const L = lay(input);
  const { session } = planned;
  const innerW = slot.w - spacing(k, input).pad * 2;
  // A wide cell keeps the pill on its right (up to a third of the width); a narrow one stacks it under the text.
  const pill = L.cell.showPill ? pillOf(input, k, planned, wide ? Math.floor(innerW / 3) : innerW) : undefined;
  const pillAside = Boolean(pill) && wide;
  const textW = pill && pillAside ? innerW - pill.w - k.m(PILL_GAP) : innerW;
  const title = clamp(wrapText(session.title, textW, TITLE_FONT(k, input), k.measure), 4, TITLE_FONT(k, input), textW, k.measure);
  const artists = L.cell.showArtists && session.artists.trim()
    ? clamp(wrapText(session.artists, textW, ARTISTS_FONT(k, input), k.measure), 2, ARTISTS_FONT(k, input), textW, k.measure)
    : [];
  const ownTime = edges.ownTime ? withSeparator(sessionTime(session), L.timeColumn.separator) : "";
  const time = ownTime ? clamp(wrapText(ownTime, textW, CELL_TIME_FONT(k, input), k.measure), 1, CELL_TIME_FONT(k, input), textW, k.measure) : [];
  const metaText = metaOf(input, session);
  const meta = metaText ? clamp(wrapText(metaText, textW, META_FONT(k, input), k.measure), 1, META_FONT(k, input), textW, k.measure) : [];
  const textH =
    title.length * lineH(k.m(L.cell.titleSize)) +
    (artists.length ? k.m(4) + artists.length * lineH(k.m(L.cell.artistsSize)) : 0) +
    (time.length ? k.m(4) + time.length * lineH(k.m(22)) : 0) +
    (meta.length ? k.m(4) + meta.length * lineH(k.m(21)) : 0);
  const blockH = pill && !pillAside ? textH + k.m(PILL_GAP) + k.m(PILL_H) : Math.max(textH, pill ? k.m(PILL_H) : 0);
  return { session, x: slot.x, w: slot.w, title, artists, time, meta, top: edges.top, bottom: edges.bottom, pill, pillAside, textW, textH, blockH };
}

/**
 * Wrap and clamp one table row at scale `k.s` on its block's columns: one content
 * cell per session in its room's slot (a room the row does not use leaves an empty
 * slot). The plan's minutes become pixels: a later start lowers the cell top, an
 * earlier end raises its bottom, and every cell of a chained row (below the block's
 * first) is lowered by the row gap too (see {@link planBlock}); every cell of a
 * misaligned row prints its own time. The row is as tall as its tallest cell plus
 * that cell's edges.
 */
function planRow(input: PosterInput, k: Metrics, row: PlannedRow, columns: number[]): RowPlan {
  const L = lay(input);
  const { pad, timeW, cellGap, rowGap } = spacing(k, input);
  const slots = cellSlots(cellGap, timeW, Math.max(1, columns.length));
  const gapAbove = row.chained ? rowGap : 0;
  const ownTime = L.cell.showTime && row.misaligned;
  const cells = row.cells.map((cell) => {
    const slot = slots[cell.slot] ?? { x: PAD + timeW, w: 0 };
    const top = gapAbove + k.m(cell.offsetMinutes * STAGGER_PX_PER_MINUTE);
    const bottom = k.m(cell.endGapMinutes * STAGGER_PX_PER_MINUTE);
    return planCell(input, k, cell, slot, columns.length === 1, { top, bottom, ownTime });
  });
  const height = Math.max(0, ...cells.map((c) => c.blockH + pad * 2 + c.top + c.bottom));
  return { y: 0, height, cells };
}

/**
 * The time column's segments. A lone synchronized row: one segment with its time.
 * A staggered or chained block: one segment per distinct start time, from where
 * those cells begin to the next start (the last one to the block's bottom), so the
 * column reads as a timeline legend beside the misaligned cells.
 */
function timeMarks(input: PosterInput, k: Metrics, block: PlannedBlock, rows: RowPlan[], height: number): TimeMark[] {
  const tf = TIME_FONT(k, input);
  const { timeW, pad } = spacing(k, input);
  const sep = lay(input).timeColumn.separator;
  const textW = timeW - pad * 2;
  const auto = lay(input).timeColumn.width === undefined;
  const wrap = (text: string) => timeLines(withSeparator(text, sep), auto, textW, tf, k.measure);
  const starts = new Map<string, number>();
  if (!block.single) {
    for (const row of rows) for (const cell of row.cells) {
      const start = cell.session.start;
      if (!start) continue;
      const top = row.y + cell.top;
      const seen = starts.get(start);
      if (seen === undefined || top < seen) starts.set(start, top);
    }
  }
  const sorted = [...starts.entries()].sort((a, b) => a[1] - b[1]);
  if (sorted.length === 0) return [{ y: 0, h: height, lines: wrap(block.time) }];
  return sorted.map(([start, y], i) => ({ y, h: (sorted[i + 1]?.[1] ?? height) - y, lines: wrap(start) }));
}

/**
 * Lay out one block: the rows stacked — a chained row rising into the one above by
 * their time overlap, so in every room the two cards sit their break apart — and
 * the time column's segments beside them. Like the app grid (which puts its start
 * label there), every cell of a chained row below the first is lowered by a fixed
 * gap — the layout's row gap — so back-to-back sessions in one room (no break)
 * never touch: `rowRiseMinutes` assumes that gap.
 */
function planBlock(input: PosterInput, k: Metrics, block: PlannedBlock): BlockPlan {
  const { timeW, pad } = spacing(k, input);
  const timeSize = timeSizeOf(input);
  const rows: RowPlan[] = [];
  let y = 0;
  block.rows.forEach((row) => {
    const rise = k.m(row.riseMinutes * STAGGER_PX_PER_MINUTE);
    const plan = planRow(input, k, row, block.columns);
    y -= rise;
    rows.push({ ...plan, y });
    y += plan.height;
  });
  // A single time must fit its cell; a legend's segments are as tall as the cells make them.
  const probe = timeMarks(input, k, block, rows, y);
  const single = probe.length === 1 && probe[0]?.y === 0;
  const height = single ? Math.max((probe[0]?.lines.length ?? 0) * lineH(k.m(timeSize)) + pad * 2, y) : y;
  return { height, timeW, marks: single ? [{ y: 0, h: height, lines: probe[0]?.lines ?? [] }] : probe, rows };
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

/** Footer logo box with a logo: about 30% of the width, as prominent as the app header's. */
const LOGO_BOX = { w: 320, h: 170 };
/** Footer box for the app-name text when the page has no logo. */
const NAME_BOX = { w: 260, h: 72 };

/** What the footer holds: the festival logo, the app name, or nothing (layout `footer.logos: false`). */
type FooterKind = "logo" | "name" | "none";

function geometry(size: PosterSize, footer: FooterKind): PosterGeometry {
  const story = size.height >= 1700;
  const footerY = size.height - (story ? 110 : 64);
  const logoBox = footer === "logo" ? LOGO_BOX : NAME_BOX;
  return {
    size,
    top: story ? 120 : 72,
    footerY,
    // The table stops above the footer's logo (or name) plus a margin; with no footer, above the bottom margin.
    limit: footer === "none" ? footerY : footerY - logoBox.h - 24,
    logoBox,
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
  const H = lay(input).header;
  const titleText = H.title.trim();
  if (titleText) {
    const title = fit(H.uppercase ? titleText.toUpperCase() : titleText, geo.titleFont, 800);
    ops.push({ kind: "text", x: cx, y: y + title.size, text: H.uppercase ? titleText.toUpperCase() : titleText, font: title.f, fill: H.titleColor ?? theme.text, align: "center" });
    y += Math.round(title.size * 1.12) + k.m(6);
  }
  const dayText = H.uppercase ? label.toUpperCase() : label;
  const day = fit(dayText, H.daySize, 800);
  if (H.glow) ops.push({ kind: "glow", x: cx, y: y + day.size * 0.6, r: Math.max(220, k.measure(dayText, day.f) * 0.8), color: H.dayColor ?? theme.accent, alpha: 0.45 });
  ops.push({ kind: "text", x: cx, y: y + day.size, text: dayText, font: day.f, fill: H.dayColor ?? theme.accent, align: "center" });
  y += Math.round(day.size * 1.12);
  const date = H.showDate ? posterDate(input.day.date) : "";
  if (date) {
    const df = canvasFont(600, k.m(28), theme.bodyFont);
    y += k.m(6);
    ops.push({ kind: "text", x: cx, y: y + k.m(28), text: date, font: df, fill: H.dateColor ?? theme.muted, align: "center" });
    y += lineH(k.m(28));
  }
  return { ops, bottom: y + k.m(36) };
}

/** Height of one item's band and track headers (with their gaps) at scale `k.s`. */
function headersHeight(input: PosterInput, k: Metrics, item: PosterItem): number {
  const { bandH, trackH, rowGap } = spacing(k, input);
  return (item.band !== undefined ? bandH + rowGap : 0) + (item.block.tracks ? trackH + rowGap : 0);
}

/** Height of a page's items at scale `k.s`. */
function blocksHeight(input: PosterInput, k: Metrics, items: PosterItem[]): number {
  const { rowGap } = spacing(k, input);
  return items.reduce((h, item, j) => h + (j > 0 ? rowGap : 0) + headersHeight(input, k, item) + planBlock(input, k, item.block).height, 0);
}

/** Greedy pagination at scale `k.s`: as many rows per page as fit under the header (always at least one). */
function paginate(input: PosterInput, k: Metrics, items: PosterItem[], avail: number): PosterItem[][] {
  const pages: PosterItem[][] = [];
  let current: PosterItem[] = [];
  for (const item of items) {
    const trial = [...current, item];
    if (current.length > 0 && blocksHeight(input, k, trial) > avail) {
      pages.push(current);
      current = [item];
    } else {
      current = trial;
    }
  }
  if (current.length > 0 || pages.length === 0) pages.push(current);
  return pages;
}

/** Paint ops for one page: backdrop, header, table, footer. */
function composePage(
  input: PosterInput, k: Metrics, geo: PosterGeometry, items: PosterItem[], label: string,
): CanvasLayout {
  const { theme, images = {} } = input;
  const L = lay(input);
  const { width, height } = geo.size;
  const header = layoutHeader(input, k, geo, label);
  // Top-aligned: the header sits in the same place on every day's image of the series.
  const headerOps = header.ops;
  let y = header.bottom;
  const ops: CanvasOp[] = [];
  const { pad, radius, rowGap, cellGap, bandH, trackH, timeW } = spacing(k, input);
  const cellText = L.cell.text ?? theme.cardText;
  const cellMuted = L.cell.mutedText ?? theme.muted;
  const timeSize = timeSizeOf(input);
  /** A card: filled (translucent theme card) or outlined (solid fill, stroked border). */
  const card = (x: number, top: number, w: number, h: number): CanvasOp =>
    L.cell.style === "outline"
      ? { kind: "rect", x, y: top, w, h, r: radius, fill: L.cell.fill ?? theme.background, stroke: L.cell.border ?? theme.accent }
      : { kind: "rect", x, y: top, w, h, r: radius, fill: L.cell.fill ?? theme.card, alpha: 0.92 };

  const drawPill = (pill: Pill, x: number, top: number) => {
    const h = k.m(PILL_H);
    ops.push({ kind: "rect", x, y: top, w: pill.w, h, r: h / 2, fill: pill.fill });
    ops.push({ kind: "text", x: x + pill.w / 2, y: top + h / 2 + k.m(7), text: pill.text, font: PILL_FONT(k, input), fill: "#ffffff", align: "center" });
  };

  items.forEach((item, j) => {
    if (j > 0) y += rowGap;
    const posterBlock = item.block;
    // A category band: a full-width bar with the festival's label, left-aligned.
    if (item.band !== undefined) {
      const text = L.bands.uppercase ? item.band.toUpperCase() : item.band;
      ops.push({ kind: "rect", x: PAD, y, w: CONTENT_W, h: bandH, r: k.m(4), fill: L.bands.fill ?? theme.accent });
      ops.push({ kind: "text", x: PAD + pad, y: y + bandH / 2 + k.m(L.bands.size) * 0.36, text: ellipsize(text, BAND_FONT(k, input), CONTENT_W - pad * 2, k.measure), font: BAND_FONT(k, input), fill: L.bands.text ?? "#ffffff", align: "left" });
      y += bandH + rowGap;
    }
    // Track headers: a small bar per column where a track block starts.
    if (posterBlock.tracks) {
      const slots = cellSlots(cellGap, timeW, Math.max(1, posterBlock.columns.length));
      posterBlock.tracks.forEach((track, i) => {
        const slot = slots[i];
        if (!track || !slot) return;
        const text = L.trackHeaders.uppercase ? track.toUpperCase() : track;
        ops.push({ kind: "rect", x: slot.x, y, w: slot.w, h: trackH, r: k.m(4), fill: L.trackHeaders.fill ?? theme.accent });
        ops.push({ kind: "text", x: slot.x + slot.w / 2, y: y + trackH / 2 + k.m(L.trackHeaders.size) * 0.36, text: ellipsize(text, TRACK_FONT(k, input), slot.w - pad, k.measure), font: TRACK_FONT(k, input), fill: L.trackHeaders.text ?? "#ffffff", align: "center" });
      });
      y += trackH + rowGap;
    }
    const block = planBlock(input, k, posterBlock);
    // Left: the time column — one cell (or plain text) per segment (a lone time, or one
    // start time per segment of a staggered block), separated like the content cells.
    const tf = TIME_FONT(k, input);
    const half = Math.round(cellGap / 2);
    block.marks.forEach((mark, n) => {
      const top = y + mark.y + (n > 0 ? half : 0);
      const h = mark.h - (n > 0 ? half : 0) - (n < block.marks.length - 1 ? half : 0);
      if (L.timeColumn.style === "cell") ops.push({ kind: "rect", x: PAD, y: top, w: block.timeW, h, r: radius, fill: L.cell.fill ?? theme.card, alpha: 0.92 });
      const textH = mark.lines.length * lineH(k.m(timeSize));
      if (textH > h) return;
      const tTop = top + (h - textH) / 2;
      mark.lines.forEach((l, i) => {
        ops.push({ kind: "text", x: PAD + block.timeW / 2, y: tTop + i * lineH(k.m(timeSize)) + k.m(timeSize) * 0.9, text: l, font: tf, fill: L.timeColumn.color ?? (L.timeColumn.style === "cell" ? theme.cardText : theme.text), align: "center" });
      });
    });
    // Right: one content cell per session, centred text, vertically centred in the cell —
    // which spans its row minus its top/bottom misalignment.
    for (const row of block.rows) for (const cell of row.cells) {
      const cellY = y + row.y + cell.top;
      const cellH = row.height - cell.top - cell.bottom;
      ops.push(card(cell.x, cellY, cell.w, cellH));
      const inner = cellH - pad * 2;
      const mid = cell.x + pad + cell.textW / 2;
      let ty: number;
      if (cell.pill && cell.pillAside) {
        // Text column on the left, pill vertically centred on the right.
        ty = cellY + pad + Math.max(0, (inner - cell.textH) / 2);
        drawPill(cell.pill, cell.x + cell.w - pad - cell.pill.w, cellY + (cellH - k.m(PILL_H)) / 2);
      } else {
        ty = cellY + pad + Math.max(0, (inner - cell.blockH) / 2);
      }
      for (const l of cell.title) {
        ops.push({ kind: "text", x: mid, y: ty + k.m(L.cell.titleSize) * 0.9, text: l, font: TITLE_FONT(k, input), fill: cellText, align: "center" });
        ty += lineH(k.m(L.cell.titleSize));
      }
      if (cell.artists.length) {
        ty += k.m(4);
        for (const l of cell.artists) {
          ops.push({ kind: "text", x: mid, y: ty + k.m(L.cell.artistsSize) * 0.9, text: l, font: ARTISTS_FONT(k, input), fill: cellText, align: "center" });
          ty += lineH(k.m(L.cell.artistsSize));
        }
      }
      if (cell.time.length) {
        ty += k.m(4);
        for (const l of cell.time) {
          ops.push({ kind: "text", x: mid, y: ty + k.m(22) * 0.9, text: l, font: CELL_TIME_FONT(k, input), fill: cellText, align: "center" });
          ty += lineH(k.m(22));
        }
      }
      if (cell.meta.length) {
        ty += k.m(4);
        for (const l of cell.meta) {
          ops.push({ kind: "text", x: mid, y: ty + k.m(21) * 0.9, text: l, font: META_FONT(k, input), fill: cellMuted, align: "center" });
          ty += lineH(k.m(21));
        }
      }
      if (cell.pill && !cell.pillAside) drawPill(cell.pill, mid - cell.pill.w / 2, ty + k.m(PILL_GAP));
    }
    y += block.height;
  });

  const backdrop: CanvasOp[] = [];
  if (images.background) {
    backdrop.push({ kind: "image", key: "background", x: 0, y: 0, w: width, h: height });
    // The same graded scrim as the share image: darker where header and footer text sit.
    backdrop.push({ kind: "scrim", x: 0, y: 0, w: width, h: height, color: theme.background, stops: [[0, 0.85], [0.3, 0.6], [0.7, 0.35], [1, 0.8]] });
  } else if (L.background.color) {
    backdrop.push({ kind: "rect", x: 0, y: 0, w: width, h: height, r: 0, fill: L.background.color });
  } else {
    backdrop.push({ kind: "gradient", x: 0, y: 0, w: width, h: height, from: theme.background, to: theme.gradientEnd });
  }
  if (!L.background.color) backdrop.push({ kind: "glow", x: width / 2, y: geo.top + 120, r: 620, color: theme.glow, alpha: 0.35 });

  // Footer: the logo (or the app name) left, the Social Dance Central logo right — unless the layout drops them.
  const footer: CanvasOp[] = [];
  if (!L.footer.logos) {
    // no footer
  } else if (images.logo) {
    const box = contain(images.logo, geo.logoBox.w, geo.logoBox.h);
    footer.push({ kind: "image", key: "logo", x: PAD, y: geo.footerY + 8 - box.height, w: box.width, h: box.height });
  } else if (input.eyebrow.trim()) {
    const f = canvasFont(700, 28, theme.headingFont);
    const [first] = clamp(wrapText(input.eyebrow.toUpperCase(), width / 2 - PAD, f, k.measure), 1, f, width / 2 - PAD, k.measure);
    if (first) footer.push({ kind: "text", x: PAD, y: geo.footerY, text: first, font: f, fill: theme.accent, align: "left" });
  }
  if (L.footer.logos && images.poweredBy) {
    const box = contain(images.poweredBy, SDC_LOGO_BOX.w, SDC_LOGO_BOX.h);
    footer.push({ kind: "image", key: "poweredBy", x: width - PAD - box.width, y: geo.footerY + 8 - box.height, w: box.width, h: box.height });
  }
  return { width, height, ops: [...backdrop, ...headerOps, ...ops, ...footer] };
}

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

/** The input with the layout's Google Fonts families (sanitised) in place of the theme's. */
function withLayoutFonts(input: PosterInput): PosterInput {
  const { fonts } = lay(input);
  const heading = fonts.heading ? sanitizeFontFamily(fonts.heading) : "";
  const body = fonts.body ? sanitizeFontFamily(fonts.body) : "";
  if (!heading && !body) return input;
  return { ...input, theme: { ...input.theme, headingFont: heading || input.theme.headingFont, bodyFont: body || input.theme.bodyFont } };
}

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

/* ───────────────────────────── rendering ───────────────────────────── */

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
  const measure = canvasMeasure(doc);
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
