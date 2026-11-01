/**
 * @file schedule-poster/layout.ts
 * @description The poster's layout engine: spacing at a scale, wrapping + clamping
 * one session's content cell (`planCell`), one table row (`planRow`), the time
 * column's segments (`timeMarks`), a whole block (`planBlock`, cached per scale so
 * pagination trials and painting never re-wrap the same block — audit ARCH-SCHED-16)
 * and the greedy pagination of a day's items under the header (`paginate`). The
 * plan's minutes become pixels here. Pure (an injected text measurer, no DOM).
 * Editor-only.
 */
import { wrapText } from "@/lib/public/schedule-canvas";
import { sessionPlace, sessionTime, type PublicScheduleSession } from "@/lib/public/schedule";
import type { PlannedBlock, PlannedCell, PlannedRow } from "@/lib/public/schedule-plan";
import {
  ARTISTS_FONT,
  CELL_TIME_FONT,
  CONTENT_W,
  META_FONT,
  PAD,
  PILL_FONT,
  PILL_GAP,
  PILL_H,
  PILL_PAD_X,
  STAGGER_PX_PER_MINUTE,
  TIME_FONT,
  TITLE_FONT,
  clamp,
  ellipsize,
  lay,
  lineH,
  timeSizeOf,
  withSeparator,
  type Metrics,
  type PosterInput,
  type PosterItem,
} from "./model";
import { timeColumnWidth, timeLines } from "./time-column";

/** The layout's spacing at scale `k.s`. */
export function spacing(k: Metrics, input: PosterInput) {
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

/** The category tag drawn on a cell. */
export interface Pill {
  text: string;
  fill: string;
  w: number;
}

/** One session's content cell: wrapped, clamped text and its x / width in the row. */
export interface CellPlan {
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

export interface BlockPlan {
  height: number;
  timeW: number;
  marks: TimeMark[];
  rows: RowPlan[];
}

/** Content cells' x and width: the width right of the time cell shared equally, the last cell absorbing rounding. */
export function cellSlots(gap: number, timeW: number, n: number): { x: number; w: number }[] {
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

/** Plans per scale, input and block: a block's plan depends on nothing else, so one is computed once per scale. */
const blockPlanCache = new WeakMap<Metrics, WeakMap<PosterInput, WeakMap<PlannedBlock, BlockPlan>>>();

/**
 * Lay out one block: the rows stacked — a chained row rising into the one above by
 * their time overlap, so in every room the two cards sit their break apart — and
 * the time column's segments beside them. Like the app grid (which puts its start
 * label there), every cell of a chained row below the first is lowered by a fixed
 * gap — the layout's row gap — so back-to-back sessions in one room (no break)
 * never touch: `rowRiseMinutes` assumes that gap. The plan is cached per
 * (scale, input, block): pagination asks for it again for every trial and painting
 * once more, and none of them may mutate it.
 */
export function planBlock(input: PosterInput, k: Metrics, block: PlannedBlock): BlockPlan {
  let perInput = blockPlanCache.get(k);
  if (!perInput) blockPlanCache.set(k, perInput = new WeakMap());
  let perBlock = perInput.get(input);
  if (!perBlock) perInput.set(input, perBlock = new WeakMap());
  const cached = perBlock.get(block);
  if (cached) return cached;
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
  const plan: BlockPlan = { height, timeW, marks: single ? [{ y: 0, h: height, lines: probe[0]?.lines ?? [] }] : probe, rows };
  perBlock.set(block, plan);
  return plan;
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
export function paginate(input: PosterInput, k: Metrics, items: PosterItem[], avail: number): PosterItem[][] {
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
