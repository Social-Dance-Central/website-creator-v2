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
 * Pure, type-only imports → export-safe (`src/lib/public`, auto-collected).
 */

/** `roomId` value for a session that spans every room (parties, shows). */
export const ALL_ROOMS = "all";

/** Times before this hour belong to the previous festival night. */
const DAY_ROLLOVER_MINUTES = 6 * 60;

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
}

export interface PublicScheduleSession {
  id: string;
  dayId: string;
  title: string;
  artists: string;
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
  /** Halos and pulsing emblems in team colours (opt-in look). */
  teamGlow: boolean;
  /** Competition logo under the app-home scoreboard (Teams & scores). */
  competitionLogo?: string;
  competitionLogoAlt?: string;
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
  team_glow?: boolean;
  competition_logo?: string;
  competition_logo_alt?: string;
  /** Editor-only: background photo of the admin's per-day Instagram export (not rendered publicly). */
  export_background?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function str(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

/** A finite number from a number or numeric string, else 0. */
function points(value: unknown): number {
  const n = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) ? n : 0;
}

function nonEmpty(value: unknown): string | undefined {
  const s = str(value)?.trim();
  return s ? s : undefined;
}

/** Item id, falling back to a positional id for legacy items without one. */
function itemId(item: Record<string, unknown>, prefix: string, index: number): string {
  return nonEmpty(item.id) ?? `${prefix}-${String(index)}`;
}

/** Normalize a schedule section's stored content. Never throws. */
export function toSchedule(content: ScheduleContentInput): PublicSchedule {
  const days = (content.days ?? []).flatMap((item, i) =>
    isRecord(item)
      ? [{ id: itemId(item, "day", i), label: str(item.label) ?? "", date: nonEmpty(item.date) }]
      : [],
  );
  const rooms = (content.rooms ?? []).flatMap((item, i) =>
    isRecord(item) ? [{ id: itemId(item, "room", i), name: str(item.name) ?? "" }] : [],
  );
  const categories = (content.categories ?? []).flatMap((item, i) =>
    isRecord(item)
      ? [{
          id: itemId(item, "category", i),
          label: str(item.label) ?? "",
          color: nonEmpty(item.color),
          hideInLegend: item.hideInLegend === true,
        }]
      : [],
  );
  const levels = (content.levels ?? []).flatMap((item, i) =>
    isRecord(item)
      ? [{ id: itemId(item, "level", i), label: str(item.label) ?? "", color: nonEmpty(item.color) }]
      : [],
  );
  const teams = (content.teams ?? []).flatMap((item, i) => {
    if (!isRecord(item)) return [];
    const name = str(item.name) ?? "";
    return [{
      id: itemId(item, "team", i),
      name,
      fullName: nonEmpty(item.fullName) ?? name,
      tagline: nonEmpty(item.tagline),
      color: nonEmpty(item.color),
      emblem: nonEmpty(item.emblem),
      logo: nonEmpty(item.logo),
      background: nonEmpty(item.background),
      points: points(item.points),
    }];
  });
  const artists = (content.artists ?? []).flatMap((item, i) => {
    if (!isRecord(item)) return [];
    const name = str(item.name)?.trim() ?? "";
    const photo = nonEmpty(item.photo);
    if (!name || !photo) return [];
    const aliases = (str(item.aliases) ?? "").split(",").map((a) => a.trim()).filter(Boolean);
    return [{
      id: itemId(item, "artist", i),
      name,
      photo,
      keys: [name, ...aliases].map((k) => k.toLowerCase()),
      scale: artistScale(item.size),
    }];
  });
  const roomIds = new Set(rooms.map((r) => r.id));
  const levelIds = new Set(levels.map((l) => l.id));
  const teamIds = new Set(teams.map((f) => f.id));
  const sessions = (content.sessions ?? []).flatMap((item, i) => {
    if (!isRecord(item)) return [];
    const roomId = str(item.roomId);
    return [{
      id: itemId(item, "session", i),
      dayId: str(item.dayId) ?? "",
      title: str(item.title) ?? "",
      artists: str(item.artists) ?? "",
      start: nonEmpty(item.start),
      end: nonEmpty(item.end),
      timeLabel: nonEmpty(item.timeLabel),
      roomId: roomId && roomIds.has(roomId) ? roomId : ALL_ROOMS,
      categoryId: nonEmpty(item.categoryId),
      levelId: levelIds.has(str(item.levelId) ?? "") ? str(item.levelId) : undefined,
      teamId: teamIds.has(str(item.teamId) ?? "") ? str(item.teamId) : undefined,
      track: nonEmpty(item.track),
      location: nonEmpty(item.location),
      description: nonEmpty(item.description),
    }];
  });
  return {
    days,
    rooms,
    categories,
    levels,
    sessions,
    teams,
    artists,
    allRoomsLabel: nonEmpty(content.all_rooms_label) ?? "Main Room",
    showLegend: content.show_legend !== false,
    showFilters: content.show_filters !== false,
    enableBookmarks: content.enable_bookmarks !== false,
    teamGlow: content.team_glow === true,
    competitionLogo: nonEmpty(content.competition_logo),
    competitionLogoAlt: nonEmpty(content.competition_logo_alt),
  };
}

/** Minutes since midnight for `HH:MM`, with pre-06:00 times pushed past midnight. */
export function sortMinutes(time: string | undefined): number | undefined {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time?.trim() ?? "");
  if (!match) return undefined;
  const minutes = Number(match[1]) * 60 + Number(match[2]);
  return minutes < DAY_ROLLOVER_MINUTES ? minutes + 24 * 60 : minutes;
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
  /** Start time shared by the row (or the first item's time when it has none). */
  start: string;
  items: PublicScheduleSession[];
}

/**
 * Group consecutive sessions into grid rows: sessions sharing a start time sit
 * side by side, an all-rooms session always gets its own row, and a room never
 * holds two cards in one row.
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
      && last.start === start
      && !last.items.some((item) => roomColumn(item, rooms) === roomColumn(session, rooms));
    if (fits) last.items.push(session);
    else rows.push({ start, items: [session] });
  }
  return rows;
}

/**
 * A row's cards in room order. The row is laid out with one equal column per
 * card — a lone session spans the full width, two share it, three take a third
 * each — so a row never shows empty room columns.
 */
export function rowItemsByRoom(row: ScheduleRow, rooms: readonly PublicScheduleRoom[]): PublicScheduleSession[] {
  return [...row.items].sort((a, b) => roomColumn(a, rooms) - roomColumn(b, rooms));
}

/** A row's time label: the shared full time when every item agrees, else the start. */
export function rowTime(row: ScheduleRow): string {
  const times = row.items.map(sessionTime);
  return times.every((t) => t === times[0]) ? (times[0] ?? row.start) : row.start;
}

/** Where a session happens: its location override, the all-rooms label, or its room. */
export function sessionPlace(session: PublicScheduleSession, schedule: PublicSchedule): string {
  if (session.location) return session.location;
  if (session.roomId === ALL_ROOMS) return schedule.allRoomsLabel;
  return schedule.rooms.find((r) => r.id === session.roomId)?.name ?? schedule.allRoomsLabel;
}

/** Local `YYYY-MM-DD` for a date (not UTC — the festival day is the visitor's day). */
export function localIsoDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** The day to open on: today's festival day if there is one, else the first day. */
export function initialDayId(days: readonly PublicScheduleDay[], now: Date): string | undefined {
  const today = localIsoDate(now);
  return (days.find((d) => d.date === today) ?? days[0])?.id;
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
  content?: unknown;
}

/**
 * The page's festival data: the first Schedule section (page order), normalized.
 * Teams and session lists read it from here, so the schedule stays the single
 * source of truth. Returns an empty schedule when the page has none.
 * `teams: false` (Teams & scores off) drops the teams, so no session keeps a team.
 */
export function scheduleFromSections(
  sections: readonly SectionLike[] | undefined,
  { teams = true }: { teams?: boolean } = {},
): PublicSchedule {
  const section = [...(sections ?? [])]
    .filter((s) => s.type === "schedule")
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))[0];
  const content = isRecord(section?.content) ? (section.content as ScheduleContentInput) : {};
  return toSchedule(teams ? content : { ...content, teams: [] });
}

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
 * Names split on "&", ",", "+", "/" and " and "; each name matches an artist's
 * name or alias case-insensitively ("Ola & Tiago" → Ola, Tiago). Names without
 * a photo ("All Artists") are skipped.
 */
export function sessionArtists(session: { artists: string }, schedule: PublicSchedule): PublicScheduleArtist[] {
  if (schedule.artists.length === 0) return [];
  const found: PublicScheduleArtist[] = [];
  for (const part of session.artists.split(/\s*(?:&|,|\+|\/|\band\b)\s*/i)) {
    const key = part.trim().toLowerCase();
    if (!key) continue;
    const artist = schedule.artists.find((a) => a.keys.includes(key));
    if (artist && !found.includes(artist)) found.push(artist);
  }
  return found;
}

/** Teams by points, highest first; ties keep the editor's team order. */
export function rankTeams(teams: readonly PublicScheduleTeam[]): PublicScheduleTeam[] {
  return [...teams].sort((a, b) => b.points - a.points);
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
  return (items ?? []).flatMap((item, i) => {
    if (!isRecord(item) || !SESSION_LIST_KINDS.has(str(item.kind) ?? "")) return [];
    return [{
      id: itemId(item, "item", i),
      kind: item.kind as PublicSessionListItem["kind"],
      sessionId: nonEmpty(item.sessionId),
      text: nonEmpty(item.text),
      detail: nonEmpty(item.detail),
    }];
  });
}
