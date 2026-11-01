/**
 * @file schedule-plan.ts
 * @description The presentation plan of one schedule day, shared by the app's room
 * grid (`ScheduleSection`) and the admin's Instagram poster (`schedule-poster`): the
 * day's blocks → rows → cells with every layout decision both draw, in MINUTES —
 * the app turns them into CSS (2px/min), the poster into canvas pixels (3px/min at
 * full scale). Neither renderer re-derives a rule:
 *  - rows (same start, or a start ≤30 min into a still-running row) chained into
 *    blocks, each block on its shared room columns (`schedule.ts` grouping rules);
 *  - per cell: its start offset and its end gap (capped at 60 min), its slot in
 *    the block's columns, the small start label (every card not starting with its
 *    block) and its colour (category, else the renderer's fallback);
 *  - per row: how far it rises into the row above, whether it is chained (the
 *    renderers then add their fixed start-label gap above every card) and whether
 *    it is misaligned (its cards print their own time);
 *  - per block: the time on top (or the poster's per-start timeline), and the
 *    track header texts where a track block starts.
 *
 * Where the renderers differ today the difference is an explicit option, set by
 * each renderer to keep its current look: `trackHeaders` ("any-row" in the app,
 * "first-row" or "off" in the poster) and `fallbackColour` (the app's primary,
 * the poster's accent). The poster's "rows" grid (one row per start, cells fixed
 * to their room's column, never misaligned) is `grid: "rows"`.
 *
 * Pure (no DOM); imports only `./schedule` → export-safe (`src/lib/public`).
 */
import {
  ALL_ROOMS,
  blockColumns,
  blockTime,
  columnCount,
  filterSessions,
  groupBlocks,
  groupRows,
  ROW_STAGGER_MAX_MINUTES,
  roomColumn,
  rowIsSynchronized,
  rowItemsByRoom,
  rowOffsetMinutes,
  rowRiseMinutes,
  sessionsForDay,
  shownEndGapMinutes,
  type PublicSchedule,
  type PublicScheduleCategory,
  type PublicScheduleSession,
  type ScheduleFilters,
  type ScheduleRow,
} from "./schedule";

/**
 * Track headers where a track block starts: each column's track read from any row
 * of the block (the app), from its first row only (the poster), or none.
 */
export type TrackHeaders = "any-row" | "first-row" | "off";

export interface ScheduleDayPlanOptions {
  /**
   * "blocks" (default): staggered rows chained into continuous blocks. "rows": one
   * row per start time, each a block of its own laid out on room columns
   * `1..max(minColumns, right-most room)` (or the full width for an all-rooms
   * session), with no offsets or end gaps.
   */
  grid?: "blocks" | "rows";
  /** "rows" grid: at least this many room columns (default 1). */
  minColumns?: number;
  /** The visitor's Level/Category filter (the app's filter row). */
  filters?: ScheduleFilters;
  trackHeaders: TrackHeaders;
  /** A category's colour; default its own `color`. Undefined → `fallbackColour`. */
  categoryColour?: (category: PublicScheduleCategory) => string | undefined;
  /** The colour of a session without a category, or whose category has no colour. */
  fallbackColour: string;
}

export interface PlannedCell {
  session: PublicScheduleSession;
  /** The session's room column (`roomColumn`; 0 = all rooms). */
  column: number;
  /** Index of its slot in the block's `columns`. */
  slot: number;
  /** Minutes the card starts below its row's start (0 in the "rows" grid). */
  offsetMinutes: number;
  /** Minutes the card stops above its row's latest end, capped at 60 (0 in the "rows" grid). */
  endGapMinutes: number;
  /** The card's own start, shown just above it: set on every card that does not start with its block. */
  startLabel?: string;
  /** Category colour, else the fallback. */
  colour: string;
}

export interface PlannedRow {
  /** Stable identity (first session in authored order). */
  key: string;
  /** Start of the row's first session (or its time label). */
  start: string;
  /** Cells in room order. */
  cells: PlannedCell[];
  /** Minutes the row rises into the previous row of its block (0 for the first row). */
  riseMinutes: number;
  /** Below the first row of a block: renderers add their fixed start-label gap above every card. */
  chained: boolean;
  /** Cards print their own time: the block is chained, or a card is offset or ends early. */
  misaligned: boolean;
}

export interface PlannedBlock {
  /** Stable identity (first row's start + first session). */
  key: string;
  rows: PlannedRow[];
  /** The room columns every row of the block is laid out on, ascending. */
  columns: number[];
  /** The time on top: a lone synchronized row's time, else the block's span. */
  time: string;
  /** A lone synchronized row (one time for the block, not a per-start timeline). */
  single: boolean;
  /** Track header per column (undefined = no header there); set only where a track block starts. */
  tracks?: (string | undefined)[];
}

export interface ScheduleDayPlan {
  /** The day's (filtered) sessions in display order. */
  sessions: PublicScheduleSession[];
  /** Room columns the day needs (right-most room used, min 1). */
  columnCount: number;
  blocks: PlannedBlock[];
}

/** A category's colour per the plan options (its own colour by default), else the fallback. */
export function categoryColour(
  category: PublicScheduleCategory | undefined,
  { categoryColour: resolve, fallbackColour }: Pick<ScheduleDayPlanOptions, "categoryColour" | "fallbackColour">,
): string {
  if (!category) return fallbackColour;
  return (resolve ? resolve(category) : category.color) ?? fallbackColour;
}

function trackHeaders(block: readonly ScheduleRow[], columns: number[], schedule: PublicSchedule, mode: TrackHeaders) {
  const { rooms } = schedule;
  const pool = mode === "first-row" ? (block[0]?.items ?? []) : block.flatMap((row) => row.items);
  return columns.map((col) => pool.find((item) => roomColumn(item, rooms) === col && item.track)?.track);
}

/** Lay out one day (see the file header). Pure. */
export function planScheduleDay(schedule: PublicSchedule, dayId: string, options: ScheduleDayPlanOptions): ScheduleDayPlan {
  const { rooms } = schedule;
  const rowsGrid = options.grid === "rows";
  const sessions = filterSessions(sessionsForDay(schedule.sessions, dayId), options.filters ?? {});
  const grouped = rowsGrid
    ? groupRows(sessions, rooms).map((row) => [row])
    : groupBlocks(groupRows(sessions, rooms, { staggerMinutes: ROW_STAGGER_MAX_MINUTES }));
  const categoryById = new Map(schedule.categories.map((c) => [c.id, c]));
  let inTracks = false;
  const blocks = grouped.map((block, b): PlannedBlock => {
    const first = block[0];
    let columns: number[];
    if (rowsGrid) {
      const items = first?.items ?? [];
      columns = items.some((item) => item.roomId === ALL_ROOMS)
        ? [0]
        : Array.from({ length: Math.max(options.minColumns ?? 1, columnCount(items, rooms)) }, (_, i) => i + 1);
    } else {
      columns = blockColumns(block, rooms);
    }
    const rows = block.map((row, r): PlannedRow => {
      const prev = block[r - 1];
      const cells = rowItemsByRoom(row, rooms).map((session): PlannedCell => {
        const column = roomColumn(session, rooms);
        const category = session.categoryId ? categoryById.get(session.categoryId) : undefined;
        return {
          session,
          column,
          slot: Math.max(0, columns.indexOf(column)),
          offsetMinutes: rowsGrid ? 0 : rowOffsetMinutes(row, session),
          endGapMinutes: rowsGrid ? 0 : shownEndGapMinutes(row, session),
          startLabel: session.start && session.start !== first?.start ? session.start : undefined,
          colour: categoryColour(category, options),
        };
      });
      return {
        key: `${row.start}-${row.items[0]?.id ?? String(r)}`,
        start: row.start,
        cells,
        riseMinutes: prev ? rowRiseMinutes(prev, row, rooms) : 0,
        chained: r > 0,
        misaligned: block.length > 1 || cells.some((c) => c.offsetMinutes > 0 || c.endGapMinutes > 0),
      };
    });
    const hasTracks = block.some((row) => row.items.some((s) => s.track));
    const tracks = options.trackHeaders !== "off" && hasTracks && !inTracks
      ? trackHeaders(block, columns, schedule, options.trackHeaders)
      : undefined;
    inTracks = hasTracks;
    return {
      key: `${first?.start ?? ""}-${first?.items[0]?.id ?? String(b)}`,
      rows,
      columns,
      time: blockTime(block),
      single: block.length === 1 && first !== undefined && rowIsSynchronized(first),
      tracks,
    };
  });
  return { sessions, columnCount: columnCount(sessions, rooms), blocks };
}
