/**
 * @file schedule.ts
 * @description Pure model for the festival-app Schedule section: normalizes the
 * stored content (tolerant of partial / pre-schema data, since exported sites
 * render their page JSON raw) and derives what the room grid needs — per-day
 * session order, time rows, column count, labels, and the day to open on.
 *
 * Ordering: sessions sort by start time where anything before 06:00 counts as
 * after midnight (a party at 00:00 follows the 22:00 show). A session without a
 * start time keeps its authored place after the session before it, so items like
 * "After shows" stay where the organiser put them.
 *
 * "Today" is the festival's date in its time zone (`app_timezone`) when the page
 * has one, else the visitor's own date, with the same 06:00 night rollover as the
 * ordering above (00:30 is still last night's day). The rollover hour, the time-zone
 * math and the positional ids / place rule live in `@shared/session-reminders`,
 * shared with the export's bookmark reminders.
 *
 * Pure; imports only the export-safe `@shared/session-reminders` → export-safe
 * (`src/lib/public`, auto-collected).
 */
import {
  ALL_ROOMS,
  festivalDate,
  festivalMinutes,
  scheduleItemIds,
  sessionPlaceOf,
} from "@shared/session-reminders";
import { isRecord } from "@shared/record";
import { t } from "./ui-strings";

/** `roomId` value for a session that spans every room (parties, shows). */
export { ALL_ROOMS };

export interface PublicScheduleDay {
  id: string;
  label: string;
  /** ISO `YYYY-MM-DD`. */
  date?: string;
}

export interface PublicScheduleRoom {
  id: string;
  name: string;
}

export interface PublicScheduleCategory {
  id: string;
  label: string;
  color?: string;
  hideInLegend: boolean;
}

/** A level: coloured badge on its sessions and an option of the Level filter. */
export interface PublicScheduleLevel {
  id: string;
  label: string;
  /** Badge colour; unset → a neutral translucent badge. */
  color?: string;
}

export interface PublicScheduleTeam {
  id: string;
  name: string;
  /** Display name; falls back to `name`. */
  fullName: string;
  tagline?: string;
  /** Team colour; falls back to the theme accent. */
  color?: string;
  emblem?: string;
  logo?: string;
  background?: string;
  /** The team's WhatsApp group invite (`teamGroupUrl`), shown only to its members in their account. */
  groupUrl?: string;
  /** Scoreboard points; 0 when unset. */
  points: number;
}

export interface PublicScheduleArtist {
  id: string;
  name: string;
  photo: string;
  /** Lower-cased name + aliases, for matching session artist names. */
  keys: string[];
  /** Photo size relative to the others (1 = default; editor "Photo size" %, clamped 0.5–2). */
  scale: number;
  /** The artist's public-profile card: `linkImage` opens `linkUrl` (both set, else no card). "" when unset. */
  linkImage: string;
  linkUrl: string;
}

export interface PublicScheduleSession {
  id: string;
  dayId: string;
  title: string;
  /** Empty when the session is marked "No artist". */
  artists: string;
  /** A "No artist" session's line under the title (where the artists would be). */
  subtitle?: string;
  start?: string;
  end?: string;
  timeLabel?: string;
  /** A room id, or {@link ALL_ROOMS}. Unknown/missing rooms resolve to ALL_ROOMS. */
  roomId: string;
  categoryId?: string;
  /** Set only when the level exists. */
  levelId?: string;
  /** Set only when the team exists. */
  teamId?: string;
  track?: string;
  location?: string;
  /** Rich-text HTML. */
  description?: string;
  /** Background artwork behind the card; takes precedence over the team's `background`. */
  background?: string;
  /** Points scoring. `0` = gives no points (dropped from the points scanner); unset = scorable. */
  points?: number;
  /** A party: the scanner offers an arrival scan and a closing scan (schema 31). */
  party?: boolean;
  /** A party's closing scan points, when they differ from the arrival `points` (schema 31).
   *  Unset = the closing scan gives the same as `points`. Only read when `party` is set. */
  closePoints?: number;
}

export interface PublicSchedule {
  days: PublicScheduleDay[];
  rooms: PublicScheduleRoom[];
  categories: PublicScheduleCategory[];
  levels: PublicScheduleLevel[];
  sessions: PublicScheduleSession[];
  teams: PublicScheduleTeam[];
  /** Artists with a photo (photo-less entries are dropped). */
  artists: PublicScheduleArtist[];
  allRoomsLabel: string;
  showLegend: boolean;
  /** Level + category filter dropdowns above the grid. */
  showFilters: boolean;
  enableBookmarks: boolean;
  /** Competition logo under the app-home scoreboard (Teams & scores). */
  competitionLogo?: string;
  competitionLogoAlt?: string;
  /** The festival's IANA time zone (`app_timezone`): "today" is its date there; unset → the visitor's date. */
  timeZone?: string;
}

export interface ScheduleContentInput {
  days?: unknown[];
  rooms?: unknown[];
  categories?: unknown[];
  levels?: unknown[];
  sessions?: unknown[];
  teams?: unknown[];
  artists?: unknown[];
  all_rooms_label?: string;
  show_legend?: boolean;
  show_filters?: boolean;
  enable_bookmarks?: boolean;
  competition_logo?: string;
  competition_logo_alt?: string;
}

function str(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

/** A stored list, or [] for anything that is not an array (raw exported page JSON). */
function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

/**
 * A team's points as the app shows them: a finite number from a number or a numeric
 * string (`"12"` → 12, imports store strings), else 0. The one points reader: the
 * editor's Points field and "Publish scores" read stored points through it too.
 */
export function teamPointsValue(value: unknown): number {
  const n = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) ? n : 0;
}

function nonEmpty(value: unknown): string | undefined {
  const s = str(value)?.trim();
  return s ? s : undefined;
}

/**
 * A stored list's records with their ids: the stored id (trimmed), else positional — the
 * one shared rule (`scheduleItemIds`), also used by the reminder plan, the collab
 * backfill and the editor. Non-record entries are skipped but keep their index.
 */
function withIds(value: unknown, prefix: string): { item: Record<string, unknown>; id: string }[] {
  const items = list(value);
  const ids = scheduleItemIds(items, prefix);
  return items.flatMap((item, i) => (isRecord(item) ? [{ item, id: ids[i] ?? "" }] : []));
}

/** A reference to another schedule item (`dayId`, `roomId`, …), trimmed like the ids it names. */
function ref(value: unknown): string | undefined {
  return str(value)?.trim();
}

/**
 * Normalize a schedule section's stored content with every feature on. Never throws.
 * Production code builds schedules with {@link scheduleFromContent} (or
 * {@link scheduleFromSections}), which apply the app's plugin switches; this raw
 * form is for tests and fixtures.
 */
export function toSchedule(content: ScheduleContentInput, language?: string): PublicSchedule {
  const days = withIds(content.days, "day").map(({ item, id }) => ({
    id,
    label: str(item.label) ?? "",
    date: nonEmpty(item.date),
  }));
  const rooms = withIds(content.rooms, "room").map(({ item, id }) => ({ id, name: str(item.name) ?? "" }));
  const categories = withIds(content.categories, "category").map(({ item, id }) => ({
    id,
    label: str(item.label) ?? "",
    color: nonEmpty(item.color),
    hideInLegend: item.hideInLegend === true,
  }));
  const levels = withIds(content.levels, "level").map(({ item, id }) => ({
    id,
    label: str(item.label) ?? "",
    color: nonEmpty(item.color),
  }));
  const teams = withIds(content.teams, "team").map(({ item, id }) => {
    const name = str(item.name) ?? "";
    return {
      id,
      name,
      fullName: nonEmpty(item.fullName) ?? name,
      tagline: nonEmpty(item.tagline),
      color: nonEmpty(item.color),
      emblem: nonEmpty(item.emblem),
      logo: nonEmpty(item.logo),
      background: nonEmpty(item.background),
      groupUrl: teamGroupUrl(item.groupUrl),
      points: teamPointsValue(item.points),
    };
  });
  const artists = withIds(content.artists, "artist").flatMap(({ item, id }) => {
    const name = str(item.name)?.trim() ?? "";
    const photo = nonEmpty(item.photo);
    if (!name || !photo) return [];
    const aliases = (str(item.aliases) ?? "").split(",").map((a) => a.trim()).filter(Boolean);
    return [{
      id,
      name,
      photo,
      keys: [name, ...aliases].map((k) => k.toLowerCase()),
      scale: artistScale(item.size),
      linkImage: nonEmpty(item.linkImage) ?? "",
      linkUrl: nonEmpty(item.linkUrl) ?? "",
    }];
  });
  const roomIds = new Set(rooms.map((r) => r.id));
  const categoryIds = new Set(categories.map((c) => c.id));
  const levelIds = new Set(levels.map((l) => l.id));
  const teamIds = new Set(teams.map((f) => f.id));
  // References are read trimmed, like the ids they name.
  const sessions = withIds(content.sessions, "session").map(({ item, id }) => {
    const roomId = ref(item.roomId);
    const categoryId = ref(item.categoryId);
    const levelId = ref(item.levelId);
    const teamId = ref(item.teamId);
    const noArtist = item.noArtist === true;
    return {
      id,
      dayId: ref(item.dayId) ?? "",
      title: str(item.title) ?? "",
      artists: noArtist ? "" : str(item.artists) ?? "",
      subtitle: noArtist ? nonEmpty(item.subtitle) : undefined,
      start: nonEmpty(item.start),
      end: nonEmpty(item.end),
      timeLabel: nonEmpty(item.timeLabel),
      roomId: roomId && roomIds.has(roomId) ? roomId : ALL_ROOMS,
      categoryId: categoryId && categoryIds.has(categoryId) ? categoryId : undefined,
      levelId: levelId && levelIds.has(levelId) ? levelId : undefined,
      teamId: teamId && teamIds.has(teamId) ? teamId : undefined,
      track: nonEmpty(item.track),
      location: nonEmpty(item.location),
      description: nonEmpty(item.description),
      background: nonEmpty(item.background),
      points: typeof item.points === "number" ? item.points : undefined,
      party: item.party === true ? true : undefined,
      closePoints: typeof item.closePoints === "number" ? item.closePoints : undefined,
    };
  });
  return {
    days,
    rooms,
    categories,
    levels,
    sessions,
    teams,
    artists,
    allRoomsLabel: nonEmpty(content.all_rooms_label) ?? t("scheduleAllRooms", language),
    showLegend: content.show_legend !== false,
    showFilters: content.show_filters !== false,
    enableBookmarks: content.enable_bookmarks !== false,
    competitionLogo: nonEmpty(content.competition_logo),
    competitionLogoAlt: nonEmpty(content.competition_logo_alt),
  };
}

/** What the app's plugin switches (`resolveAppConfig`) let a schedule show. */
export interface ScheduleFeatures {
  /** Teams & scores: off → no teams, and no session keeps a team. */
  teams: boolean;
  /** My schedule: off → no bookmarks (and no share image), whatever the section says. */
  mySchedule: boolean;
  /** The festival's IANA time zone (`app_timezone`), for the day to open on. */
  timeZone?: string;
  /** The site language: the stock all-rooms label ("Main Room") is written in it. Unset → English. */
  language?: string;
}

/**
 * THE way to build a schedule from a Schedule section's stored `content` (any
 * shape — raw exported JSON included). Reads the whole content bag, so a new field
 * reaches every renderer; the plugin switches are applied here, once: Teams off
 * drops the teams and with them every session's `teamId`, My schedule off turns
 * bookmarks off. Pure; callers memoize it on the content's identity.
 */
export function scheduleFromContent(
  content: unknown,
  { teams, mySchedule, timeZone, language }: ScheduleFeatures,
): PublicSchedule {
  const bag = isRecord(content) ? (content as ScheduleContentInput) : {};
  const schedule = toSchedule(teams ? bag : { ...bag, teams: [] }, language);
  return { ...schedule, enableBookmarks: mySchedule && schedule.enableBookmarks, timeZone: nonEmpty(timeZone) };
}

/**
 * Minutes since midnight for `HH:MM`, with pre-06:00 times pushed past midnight (`24:30`
 * reads like `00:30`): the shared `festivalMinutes` rule, the same reading the reminder
 * plan's instants use, so every session shown at a time is also remindable.
 */
export function sortMinutes(time: string | undefined): number | undefined {
  return festivalMinutes(time);
}

/** The longest session an end that reads earlier than its start can still describe (an overnight party). */
const OVERNIGHT_MAX_MINUTES = 12 * 60;

/**
 * Minutes since midnight of a session's end, in the same frame as its start. An end that
 * sorts before the start is the next morning's when that makes a plausible overnight
 * session: "02:00" ending "07:00" (07:00 sorts as 420, the start as 1560) or "22:00"
 * ending "07:00" move a day on; "14:00" ending "13:30" stays as written (a typo, not a
 * 23-hour session). Undefined without an end.
 */
export function endMinutes(session: Pick<PublicScheduleSession, "start" | "end">): number | undefined {
  const end = sortMinutes(session.end);
  const start = sortMinutes(session.start);
  if (end === undefined || start === undefined || end >= start) return end;
  return end + 24 * 60 - start <= OVERNIGHT_MAX_MINUTES ? end + 24 * 60 : end;
}

/** One day's sessions in display order (see file header for the rules). */
export function sessionsForDay(
  sessions: readonly PublicScheduleSession[],
  dayId: string,
): PublicScheduleSession[] {
  let previousKey = -1;
  return sessions
    .filter((s) => s.dayId === dayId)
    .map((session, index) => {
      const key = sortMinutes(session.start) ?? previousKey;
      previousKey = key;
      return { session, key, index };
    })
    .sort((a, b) => a.key - b.key || a.index - b.index)
    .map(({ session }) => session);
}

/** The visitor's filter choices; `undefined` = "All". */
export interface ScheduleFilters {
  levelId?: string;
  categoryId?: string;
}

/** Sessions matching every chosen filter (a session without a level/category only matches "All"). */
export function filterSessions(
  sessions: readonly PublicScheduleSession[],
  filters: ScheduleFilters,
): PublicScheduleSession[] {
  return sessions.filter(
    (s) => (!filters.levelId || s.levelId === filters.levelId)
      && (!filters.categoryId || s.categoryId === filters.categoryId),
  );
}

/** The time shown for a session: its label override, `start-end`, or `start`. */
export function sessionTime(session: PublicScheduleSession): string {
  if (session.timeLabel) return session.timeLabel;
  if (session.start && session.end) return `${session.start}-${session.end}`;
  return session.start ?? "";
}

/** 1-based grid column of a session's room (0 for an all-rooms session). */
export function roomColumn(session: PublicScheduleSession, rooms: readonly PublicScheduleRoom[]): number {
  if (session.roomId === ALL_ROOMS) return 0;
  return rooms.findIndex((r) => r.id === session.roomId) + 1;
}

/** Number of room columns a day needs: the right-most room it uses (min 1). */
export function columnCount(
  sessions: readonly PublicScheduleSession[],
  rooms: readonly PublicScheduleRoom[],
): number {
  return Math.max(1, ...sessions.map((s) => roomColumn(s, rooms)));
}

export interface ScheduleRow {
  /** Start time of the row's first session (or its time label when it has no start). */
  start: string;
  items: PublicScheduleSession[];
}

/**
 * Longest start-time stagger (minutes, inclusive) at which a session that starts
 * while a row's sessions are still running still joins that row: a 18:30 class
 * beside a 18:00-19:00 one shares the row; a later start gets its own row.
 */
export const ROW_STAGGER_MAX_MINUTES = 30;

/**
 * Longest end-time gap the renderers draw (see {@link rowEndGapMinutes}): a 2h
 * party beside a 1h class would otherwise leave a huge hole under the class.
 */
export const ROW_END_GAP_MAX_MINUTES = 60;

/** Minutes from the row's start to a session's start (0 when equal, earlier, or unknown). */
export function rowOffsetMinutes(row: ScheduleRow, session: PublicScheduleSession): number {
  const rowStart = sortMinutes(row.start);
  const start = sortMinutes(session.start);
  return rowStart === undefined || start === undefined ? 0 : Math.max(0, start - rowStart);
}

/**
 * Minutes from a session's end to the latest known end in its row (0 when the
 * session or no row item has an end); the app grid shortens the card from the
 * bottom by it, so a 10:15-11:00 card beside a 10:00-11:30 one is misaligned at both edges.
 */
export function rowEndGapMinutes(row: ScheduleRow, session: PublicScheduleSession): number {
  const end = endMinutes(session);
  if (end === undefined) return 0;
  const latest = Math.max(...row.items.map((item) => endMinutes(item) ?? -Infinity));
  return Number.isFinite(latest) ? Math.max(0, latest - end) : 0;
}

/** The end gap the renderers draw: {@link rowEndGapMinutes} capped at {@link ROW_END_GAP_MAX_MINUTES}. */
export function shownEndGapMinutes(row: ScheduleRow, session: PublicScheduleSession): number {
  return Math.min(ROW_END_GAP_MAX_MINUTES, rowEndGapMinutes(row, session));
}

/** True when `session` starts at most `limit` minutes into the row while all its sessions still run. */
function staggersInto(row: ScheduleRow, session: PublicScheduleSession, limit: number): boolean {
  const offset = rowOffsetMinutes(row, session);
  const start = sortMinutes(session.start);
  if (offset <= 0 || offset > limit || start === undefined) return false;
  return row.items.every((item) => {
    const end = endMinutes(item);
    return end !== undefined && start < end;
  });
}

/**
 * Group consecutive sessions into grid rows: sessions sharing a start time sit
 * side by side, an all-rooms session always gets its own row, and a room never
 * holds two cards in one row. A session that starts up to
 * {@link ROW_STAGGER_MAX_MINUTES} later while the row's sessions are still running
 * (known `end` after its start) joins the row too (its card is drawn offset by
 * {@link rowOffsetMinutes}).
 */
export function groupRows(
  sessions: readonly PublicScheduleSession[],
  rooms: readonly PublicScheduleRoom[],
): ScheduleRow[] {
  const rows: ScheduleRow[] = [];
  for (const session of sessions) {
    const start = session.start ?? sessionTime(session);
    const last = rows.at(-1);
    const fits = last
      && session.roomId !== ALL_ROOMS
      && last.items.every((item) => item.roomId !== ALL_ROOMS)
      && (last.start === start || staggersInto(last, session, ROW_STAGGER_MAX_MINUTES))
      && !last.items.some((item) => roomColumn(item, rooms) === roomColumn(session, rooms));
    if (fits) last.items.push(session);
    else rows.push({ start, items: [session] });
  }
  return rows;
}

/** A row's start in minutes (see {@link sortMinutes}); undefined for an untimed row. */
export function rowStartMinutes(row: ScheduleRow): number | undefined {
  return sortMinutes(row.start);
}

/** A row's latest known end in minutes; undefined when no session has an end. */
export function rowEndMinutes(row: ScheduleRow): number | undefined {
  const ends = row.items.map((item) => endMinutes(item)).filter((m): m is number => m !== undefined);
  return ends.length ? Math.max(...ends) : undefined;
}

/** True when every session in the row starts together (a lone session does). */
export function rowIsSynchronized(row: ScheduleRow): boolean {
  return row.items.every((item) => (item.start ?? sessionTime(item)) === row.start);
}

/** Minutes the previous row's latest end runs past the next row's start (0 when it ends first, or unknown). */
export function rowOverlapMinutes(prev: ScheduleRow, next: ScheduleRow): number {
  const end = rowEndMinutes(prev);
  const start = rowStartMinutes(next);
  return end === undefined || start === undefined ? 0 : Math.max(0, end - start);
}

/**
 * Rows chained into blocks, the unit the renderers label: a staggered row (its
 * sessions do not all start together) that starts before the previous row's
 * latest end continues that row's block, so back-to-back staggered slots read as
 * one continuous timeline under a single time range; a synchronized row — the
 * next time everything starts together — or a clean break starts a new block.
 */
export function groupBlocks(rows: readonly ScheduleRow[]): ScheduleRow[][] {
  const blocks: ScheduleRow[][] = [];
  for (const row of rows) {
    const last = blocks.at(-1);
    const prev = last?.at(-1);
    if (last && prev && !rowIsSynchronized(row) && rowOverlapMinutes(prev, row) > 0) last.push(row);
    else blocks.push([row]);
  }
  return blocks;
}

/**
 * The time on top of a block: a lone synchronized row keeps {@link rowTime};
 * a staggered or chained block shows its span, first start to latest end
 * ("18:00-20:45"), each card then printing its own time.
 */
export function blockTime(block: readonly ScheduleRow[]): string {
  const first = block[0];
  if (!first) return "";
  if (block.length === 1 && rowIsSynchronized(first)) return rowTime(first);
  let latest: PublicScheduleSession | undefined;
  for (const item of block.flatMap((row) => row.items)) {
    const end = endMinutes(item);
    if (end !== undefined && (latest === undefined || end > (endMinutes(latest) ?? -1))) latest = item;
  }
  return latest?.end ? `${first.start}-${latest.end}` : first.start;
}

/** The room columns a block uses (see {@link roomColumn}), ascending; every row of the block is laid out on them. */
export function blockColumns(block: readonly ScheduleRow[], rooms: readonly PublicScheduleRoom[]): number[] {
  return [...new Set(block.flatMap((row) => row.items.map((item) => roomColumn(item, rooms))))].sort((a, b) => a - b);
}

/**
 * How many minutes the next row of a block may rise into the previous one so
 * that, in every room, the two cards sit exactly their break apart: the rows'
 * time overlap, limited so no room's next card touches its previous card. The
 * renderers add a fixed gap above every card of a chained row (the app grid: its
 * start-label height), so back-to-back cards (no break)
 * still sit that gap apart and the label never needs extra room here.
 */
export function rowRiseMinutes(prev: ScheduleRow, next: ScheduleRow, rooms: readonly PublicScheduleRoom[]): number {
  let rise = rowOverlapMinutes(prev, next);
  for (const item of next.items) {
    const above = prev.items.find((p) => roomColumn(p, rooms) === roomColumn(item, rooms));
    if (!above) continue;
    const top = rowOffsetMinutes(next, item);
    const bottom = shownEndGapMinutes(prev, above);
    rise = Math.min(rise, bottom + top);
  }
  return rise;
}

/**
 * A row's cards in room order. The row is laid out with one equal column per
 * card — a lone session spans the full width, two share it, three take a third
 * each — so a row never shows empty room columns.
 */
export function rowItemsByRoom(row: ScheduleRow, rooms: readonly PublicScheduleRoom[]): PublicScheduleSession[] {
  return [...row.items].sort((a, b) => roomColumn(a, rooms) - roomColumn(b, rooms));
}

/** A row's time label: the shared full time when every item agrees, else the row's start. */
export function rowTime(row: ScheduleRow): string {
  const times = row.items.map(sessionTime);
  return times.every((t) => t === times[0]) ? (times[0] ?? row.start) : row.start;
}

/** Where a session happens: its location override, the all-rooms label, or its room. */
export function sessionPlace(session: PublicScheduleSession, schedule: PublicSchedule): string {
  return sessionPlaceOf(session, schedule.rooms, schedule.allRoomsLabel);
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The day to open on. "Today" is the festival date ({@link festivalDate}): the
 * date in the festival's time zone when one is set (a visitor abroad, or a phone
 * still on home time, still opens on the festival's day), else the visitor's own
 * date — and, like session ordering and reminders, the festival night runs until
 * the 06:00 rollover, so 00:30 on Saturday is still Friday's night and keeps
 * Friday's tab.
 *
 * Outside a day's date: between days (or before the festival) the next upcoming
 * day opens, after the last day it is the LAST day (the festival is over; the
 * final programme is what is worth showing, not day one). Days without a date
 * are never matched; with no dated day at all the first day opens.
 */
export function initialDayId(days: readonly PublicScheduleDay[], now: Date, timeZone?: string): string | undefined {
  const today = festivalDate(now, timeZone);
  const dated = days.filter((d): d is PublicScheduleDay & { date: string } => ISO_DAY.test(d.date ?? ""));
  const exact = dated.find((d) => d.date === today);
  if (exact) return exact.id;
  const upcoming = dated.filter((d) => d.date > today).sort((a, b) => a.date.localeCompare(b.date))[0];
  if (upcoming) return upcoming.id;
  const last = [...dated].sort((a, b) => a.date.localeCompare(b.date)).at(-1);
  return (last ?? days[0])?.id;
}

/** Day-tab text: big day-of-month (from `date`) and a short weekday label ("FRI"). */
export function dayTabParts(day: PublicScheduleDay): { big: string; small: string } {
  const dayOfMonth = /^\d{4}-\d{2}-(\d{2})$/.exec(day.date ?? "")?.[1];
  const short = day.label.trim().slice(0, 3).toUpperCase();
  return dayOfMonth
    ? { big: String(Number(dayOfMonth)), small: short }
    : { big: day.label.trim() || "—", small: "" };
}

/** Minimal section shape for locating the page's schedule (export-safe, untyped). */
interface SectionLike {
  type: string;
  sort_order?: number;
  show?: boolean;
  content?: unknown;
}

/**
 * The page's festival data: the first SHOWN Schedule section (page order), normalized
 * (a hidden draft schedule placed first is skipped, like the reminder plan does; when
 * every schedule is hidden the first one still serves). Teams and session lists read it
 * from here, so the schedule stays the single source of truth. Returns an empty schedule
 * when the page has none. The plugin switches apply as in {@link scheduleFromContent}.
 */
export function scheduleFromSections(
  sections: readonly SectionLike[] | undefined,
  features: ScheduleFeatures,
): PublicSchedule {
  const schedules = [...(sections ?? [])]
    .filter((s) => s.type === "schedule")
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  const section = schedules.find((s) => s.show !== false) ?? schedules[0];
  return scheduleFromContent(section?.content, features);
}

/** Between two artist names: a symbol, or a conjunction of a supported language (English, es, ca, pt, fr, de, it, nl). */
const ARTIST_SEPARATOR = /\s*[&,+/]\s*|\s+(?:and|y|i|e|et|und|en)\s+/i;

export const ARTIST_SIZE_MIN = 50;
export const ARTIST_SIZE_MAX = 200;

/** An artist's photo scale from its stored percent size (default 100, clamped 50–200). */
function artistScale(size: unknown): number {
  const n = typeof size === "number" ? size : typeof size === "string" ? Number(size) : NaN;
  if (!Number.isFinite(n)) return 1;
  return Math.min(ARTIST_SIZE_MAX, Math.max(ARTIST_SIZE_MIN, n)) / 100;
}

/**
 * The artist photos for a session, in the order its artist names are written.
 * Names split on "&", ",", "+", "/" and the app languages' conjunctions (" and ", " y ",
 * " i ", " e ", " et ", " und ", " en "); each name matches an artist's
 * name or alias case-insensitively ("Ola & Tiago" → Ola, Tiago). Names without
 * a photo ("All Artists") are skipped.
 */
export function sessionArtists(session: { artists: string }, schedule: PublicSchedule): PublicScheduleArtist[] {
  if (schedule.artists.length === 0) return [];
  const found: PublicScheduleArtist[] = [];
  for (const part of session.artists.split(ARTIST_SEPARATOR)) {
    const key = part.trim().toLowerCase();
    if (!key) continue;
    const artist = schedule.artists.find((a) => a.keys.includes(key));
    if (artist && !found.includes(artist)) found.push(artist);
  }
  return found;
}

/** A name normalised for artist matching: lower-cased, with hyphens, dots, underscores and runs of spaces all reduced to one space. */
function artistMatchKey(value: string): string {
  return value.toLowerCase().replace(/[\s._-]+/g, " ").trim();
}

/**
 * Does one normalised name lead the other on a word boundary — equal, or the shorter one is
 * the leading run of words of the longer? So the roster name "Aaron" matches the profile name
 * "Aaron Bradley-Bevan" (and vice versa), but "Aaron" never matches "Ron Aaronson".
 */
function artistNameLeads(a: string, b: string): boolean {
  return a === b || a.startsWith(`${b} `) || b.startsWith(`${a} `);
}

/**
 * The schedule artist a name belongs to: the profile name (or any single name) matched against
 * each artist's `keys` (its name and aliases, the same keys sessionArtists uses) leniently — an
 * artist listed by a short or stage name ("Aaron") still matches the full ticket/profile name
 * ("Aaron Bradley-Bevan"), and hyphen/spacing differences are ignored. Null when none matches.
 */
export function artistByName(artists: readonly PublicScheduleArtist[], name: string | null | undefined): PublicScheduleArtist | null {
  const key = artistMatchKey(name ?? "");
  if (!key) return null;
  return artists.find((a) => a.keys.some((k) => artistNameLeads(key, artistMatchKey(k)))) ?? null;
}

/** Teams by points, highest first; ties keep the editor's team order. */
export function rankTeams(teams: readonly PublicScheduleTeam[]): PublicScheduleTeam[] {
  return [...teams].sort((a, b) => b.points - a.points);
}

/**
 * A WhatsApp group invite as the app links it: `https://chat.whatsapp.com/<code>` (an
 * `/invite/` path and the share link's query string are dropped); anything else is undefined,
 * so the account card never links elsewhere.
 */
export function teamGroupUrl(value: unknown): string | undefined {
  const code = typeof value === "string" ? /^https:\/\/chat\.whatsapp\.com\/(?:invite\/)?([A-Za-z0-9]{10,40})(?:[/?#]|$)/.exec(value.trim())?.[1] : undefined;
  return code ? `https://chat.whatsapp.com/${code}` : undefined;
}

/** A team's sessions across the festival, in day then display order. */
export function sessionsForTeam(schedule: PublicSchedule, teamId: string): PublicScheduleSession[] {
  return schedule.days.flatMap((day) =>
    sessionsForDay(schedule.sessions, day.id).filter((s) => s.teamId === teamId),
  );
}

/** The day label a session belongs to ("" when its day is gone). */
export function sessionDayLabel(session: PublicScheduleSession, schedule: PublicSchedule): string {
  return schedule.days.find((d) => d.id === session.dayId)?.label ?? "";
}

export interface PublicSessionListItem {
  id: string;
  kind: "session" | "team" | "heading";
  sessionId?: string;
  text?: string;
  detail?: string;
}

const SESSION_LIST_KINDS = new Set(["session", "team", "heading"]);

/** Normalize a Session list section's entries; unknown kinds are dropped. */
export function toSessionListItems(items: unknown[] | undefined): PublicSessionListItem[] {
  return withIds(items, "item").flatMap(({ item, id }) => {
    if (!SESSION_LIST_KINDS.has(str(item.kind) ?? "")) return [];
    return [{
      id,
      kind: item.kind as PublicSessionListItem["kind"],
      sessionId: nonEmpty(item.sessionId),
      text: nonEmpty(item.text),
      detail: nonEmpty(item.detail),
    }];
  });
}
