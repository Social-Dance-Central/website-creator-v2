/**
 * @file poster-layout.ts
 * @description The Instagram export's layout config: every festival has its own
 * preferred poster look, so an admin can upload a JSON (Schedule tab → Instagram
 * export → Layout) that is stored on the schedule section (`export_layout`) and
 * applied by `schedule-poster` when the day images are created. Every key is
 * optional — a missing one keeps the default (the stock look), so a file may hold
 * only the overrides. `parsePosterLayout` validates leniently: unknown keys are
 * ignored, a wrong value is reported and replaced by its default, so a typo never
 * blocks an export. `DEFAULT_POSTER_LAYOUT` doubles as the template admins download.
 *
 * What a layout can change (see the Bachata Beyond 2026 mockups for the motivation):
 *  - background: a solid colour instead of the theme gradient (the uploaded photo still wins);
 *  - header: the big title line ("SCHEDULE", or none), the day's size/colour/glow, the date;
 *  - bands: full-width category bands with the festival's own labels and groups;
 *  - trackHeaders: small per-column bars with the session track above a track block
 *    (on by default, as in the app; `enabled: false` hides them);
 *  - grid: "blocks" (staggered rows chained into continuous blocks, the stock look) or
 *    "rows" (one row per start time, cells fixed to their room's column);
 *  - timeColumn: a card or plain text, the separator between start and end, its width (auto by
 *    default: as narrow as the time labels allow) and font size (small by default);
 *  - cell: filled or outlined cards, which lines they print;
 *  - fonts: Google Fonts families for headings/body (loaded on demand);
 *  - footer: whether the festival and Social Dance Central logos are drawn.
 */
import { z } from "zod";

const color = z.string().trim().min(1).max(64);
const font = z.string().trim().min(1).max(64);

const schema = z.object({
  version: z.literal(1).default(1),
  background: z.object({
    /** Solid colour instead of the theme gradient. */
    color: color.optional(),
  }).prefault({}),
  header: z.object({
    /** The line above the day ("SCHEDULE"); "" draws only the day. */
    title: z.string().max(40).default("SCHEDULE"),
    showDate: z.boolean().default(true),
    /** A soft glow behind the day name. */
    glow: z.boolean().default(false),
    titleColor: color.optional(),
    dayColor: color.optional(),
    dateColor: color.optional(),
    /** The day name's font size at full scale (the title is sized from it). */
    daySize: z.number().min(32).max(200).default(64),
    uppercase: z.boolean().default(true),
  }).prefault({}),
  bands: z.object({
    /** A band appears where the group of the session's category changes; no groups = no bands. */
    groups: z.array(z.object({ label: z.string().max(60), categories: z.array(z.string()).default([]) })).default([]),
    fill: color.optional(),
    text: color.optional(),
    size: z.number().min(16).max(60).default(30),
    uppercase: z.boolean().default(true),
  }).prefault({}),
  trackHeaders: z.object({
    /** Per-column bars with the session track above a track block (read from any of its rows, as in the app); `false` hides them. */
    enabled: z.boolean().default(true),
    fill: color.optional(),
    text: color.optional(),
    size: z.number().min(14).max(40).default(22),
    uppercase: z.boolean().default(true),
  }).prefault({}),
  grid: z.object({
    mode: z.enum(["blocks", "rows"]).default("blocks"),
    /** "rows" only: the fewest columns a row is split into (a lone room-1 class stays in the left half). */
    minColumns: z.number().int().min(1).max(4).default(2),
    rowGap: z.number().min(0).max(80).default(10),
    cellGap: z.number().min(0).max(60).default(10),
  }).prefault({}),
  timeColumn: z.object({
    style: z.enum(["cell", "text"]).default("cell"),
    /** Between the start and the end ("18:00 - 19:00"). */
    separator: z.string().max(5).default("-"),
    /**
     * Share of the table width. Absent = auto: as narrow as the day's time labels allow
     * (a range stacks "21:00-" over "22:00"), the rest of the width goes to the sessions.
     */
    width: z.number().min(0.12).max(0.4).optional(),
    /** Font size at full scale. Absent = 26, never above the session title size. */
    size: z.number().min(18).max(60).optional(),
    color: color.optional(),
  }).prefault({}),
  cell: z.object({
    style: z.enum(["filled", "outline"]).default("filled"),
    fill: color.optional(),
    /** Outline colour (outline style only). */
    border: color.optional(),
    radius: z.number().min(0).max(40).default(14),
    text: color.optional(),
    mutedText: color.optional(),
    showArtists: z.boolean().default(true),
    /** The session's own time line (always shown in misaligned/chained rows unless false). */
    showTime: z.boolean().default(true),
    showPlace: z.boolean().default(true),
    showTrack: z.boolean().default(true),
    showPill: z.boolean().default(true),
    titleSize: z.number().min(16).max(48).default(30),
    artistsSize: z.number().min(14).max(40).default(26),
    /** Vertical padding inside a cell at full scale. */
    padding: z.number().min(4).max(48).default(16),
  }).prefault({}),
  fonts: z.object({
    /** Google Fonts family names; unset = the page theme's fonts. */
    heading: font.optional(),
    body: font.optional(),
  }).prefault({}),
  footer: z.object({
    /** The festival logo (left) and the Social Dance Central logo (right). */
    logos: z.boolean().default(true),
  }).prefault({}),
});

export type PosterLayout = z.infer<typeof schema>;

/** The stock look (every default); also the template admins download to start from. */
export const DEFAULT_POSTER_LAYOUT: PosterLayout = schema.parse({});

export interface ParsedPosterLayout {
  layout: PosterLayout;
  /** Keys that were dropped (with why); empty when the file was fully valid. */
  errors: string[];
}

/** True for a plain (non-array) object. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * A layout from a parsed JSON value. Lenient: each top-level group is validated on
 * its own, a bad group (or bad key inside it, reported by path) falls back to its
 * default so the rest of the file still applies. A non-object is the default layout
 * with one error.
 */
export function parsePosterLayout(value: unknown): ParsedPosterLayout {
  if (!isRecord(value)) return { layout: DEFAULT_POSTER_LAYOUT, errors: ["The layout must be a JSON object."] };
  const whole = schema.safeParse(value);
  if (whole.success) return { layout: whole.data, errors: [] };
  // Repair key by key: drop the offending leaf keys and re-parse.
  const errors = whole.error.issues.map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`);
  const repaired: Record<string, unknown> = structuredClone(value);
  for (const issue of whole.error.issues) {
    const path = issue.path.map(String);
    if (path.length === 0) continue;
    let node: unknown = repaired;
    for (const key of path.slice(0, -1)) {
      node = isRecord(node) ? node[key] : Array.isArray(node) ? node[Number(key)] : undefined;
    }
    const last = path.at(-1);
    if (isRecord(node) && last !== undefined) Reflect.deleteProperty(node, last);
    else if (Array.isArray(node) && last !== undefined) node.splice(Number(last), 1);
  }
  const again = schema.safeParse(repaired);
  if (again.success) return { layout: again.data, errors };
  // A group is broken beyond leaf repair (e.g. `header: 5`): drop the whole groups that still fail.
  for (const issue of again.error.issues) {
    const top = issue.path[0];
    if (typeof top === "string") Reflect.deleteProperty(repaired, top);
  }
  const last = schema.safeParse(repaired);
  return { layout: last.success ? last.data : DEFAULT_POSTER_LAYOUT, errors };
}

/** The layout stored on a schedule section, or the default when none / unreadable. */
export function posterLayoutOf(stored: unknown): PosterLayout {
  return stored === undefined || stored === null ? DEFAULT_POSTER_LAYOUT : parsePosterLayout(stored).layout;
}

/** The layout as pretty JSON (the template download, or a saved layout). */
export function posterLayoutJson(layout: PosterLayout = DEFAULT_POSTER_LAYOUT): string {
  return `${JSON.stringify(layout, null, 2)}\n`;
}
