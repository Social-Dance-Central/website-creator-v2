/**
 * @file server/shared/session-reminders.ts
 * @description Pure rules shared by the three halves of bookmark reminders (a push
 * to an attendee {@link REMINDER_LEAD_MINUTES} minutes before every session they
 * bookmarked in a festival app):
 *
 * - the published app's schedule and bookmark sync (`src/lib/public/schedule.ts`,
 *   `src/lib/public/bookmark-sync.ts`): the festival "today" in the festival's time
 *   zone, and the key a bookmark is stored under in the festival project;
 * - the export (`server/shared/reminder-plan.ts`), which turns every
 *   session's local day + start time into an instant baked into server.js;
 * - the schedule reading rules both sides must agree on so a reminder's key matches the
 *   bookmark the app stored: the positional item ids ({@link scheduleItemIds}), where a
 *   session happens ({@link sessionPlaceOf}) and the stock all-rooms label
 *   ({@link defaultAllRoomsLabel}) — the app's `toSchedule` and the export's reminder plan
 *   call the same functions (ARCH-SCHED-4);
 * - the festival project's schema (`supabase-app/migrations/0007_session_reminders.sql`,
 *   whose `bookmarks_session_key` CHECK mirrors {@link BOOKMARK_KEY_RE}).
 *
 * Time zones are IANA names (`page.app_timezone`, e.g. "Europe/Madrid"); the
 * offset math uses only `Intl.DateTimeFormat`, so it runs unchanged in Node and in
 * every browser. A local time that does not exist (the spring-forward gap) or
 * happens twice (the autumn fall-back) resolves like Temporal's "compatible"
 * disambiguation: a gap moves forward by the gap's length (02:30 → 03:30), an
 * overlap takes the earlier instant (the first 02:30) — so a reminder is never
 * late.
 *
 * Dependency-free and browser-safe: on the `@shared/*` allow-list and collected
 * into exported sites (`EXPORT_MANIFEST.sharedRegistryFiles`).
 */
import { pickLocalized, type LocalizedTable } from "./localized.js";
import { isRecord } from "./record.js";

/** Reminders go out this many minutes before a bookmarked session starts. */
export const REMINDER_LEAD_MINUTES = 10;

/** Schedule times before this hour belong to the previous festival night (a 01:00 party follows Friday's 22:00 show). */
export const DAY_ROLLOVER_MINUTES = 6 * 60;

/** `roomId` value for a session that spans every room (parties, shows). */
export const ALL_ROOMS = "all";

/**
 * Every id of one stored schedule list (`days`, `sessions`, …), index-aligned with `items`:
 * the item's stored id, trimmed, else positional (`session-3`, its index in the stored
 * list) for legacy items without one. A positional id another item of the list already
 * uses (a stored `session-1` next to an id-less item at index 1) takes the first free
 * `-2`, `-3`, … suffix (`session-1-2`), so the rule never gives two items one id
 * (ARCH-SCHED-4); stored ids are kept as written. A non-record entry gets "". The app's
 * bookmarks (`toSchedule`), the reminder keys, the collab backfill and the editor's
 * Schedule tab all read ids through this, so there is exactly one implementation.
 */
export function scheduleItemIds(items: readonly unknown[], prefix: string): string[] {
  const stored = items.map((item) =>
    isRecord(item) && typeof item.id === "string" ? item.id.trim() : "",
  );
  const taken = new Set(stored.filter(Boolean));
  return items.map((item, index) => {
    const own = stored[index];
    if (own) return own;
    if (!isRecord(item)) return "";
    const positional = `${prefix}-${String(index)}`;
    let id = positional;
    for (let n = 2; taken.has(id); n += 1) id = `${positional}-${String(n)}`;
    taken.add(id);
    return id;
  });
}

/** A session's reference fields: each holds the id of another schedule item (or "all" for `roomId`). */
export const SESSION_REFERENCE_KEYS = ["dayId", "roomId", "categoryId", "levelId", "teamId"] as const;

/** The stock "all rooms" label, per language (the Notifications / festival-app languages; others fall back to English). */
export const DEFAULT_ALL_ROOMS_LABELS: LocalizedTable = {
  en: "Main Room",
  es: "Sala principal",
  ca: "Sala principal",
  fr: "Salle principale",
  de: "Hauptsaal",
  it: "Sala principale",
  pt: "Sala principal",
  nl: "Hoofdzaal",
};

/** The stock all-rooms label for `lang`: exact, then base subtag ("pt-BR" → "pt"), then English — like ui-strings' `t()`. */
export function defaultAllRoomsLabel(lang: string | undefined): string {
  return pickLocalized(DEFAULT_ALL_ROOMS_LABELS, lang);
}

/**
 * Where a session happens: its location override, else its room's name, else
 * `allRoomsLabel` (an all-rooms session, or a room that no longer exists). Trimmed.
 */
export function sessionPlaceOf(
  session: { readonly location?: string; readonly roomId?: string },
  rooms: readonly { readonly id: string; readonly name: string }[],
  allRoomsLabel: string,
): string {
  const location = session.location?.trim();
  if (location) return location;
  if (session.roomId === undefined || session.roomId === ALL_ROOMS) return allRoomsLabel;
  const room = rooms.find((r) => r.id === session.roomId);
  return room ? room.name.trim() : allRoomsLabel;
}

/** Most bookmarks one attendee mirrors to the festival project (the schema-1 row cap trigger enforces the same; session-reminders.test.ts keeps them equal). */
export const BOOKMARK_SYNC_MAX = 1000;

/**
 * A bookmark as stored in the festival project: `<schedule section id>/<session id>`.
 * Mirrors the `bookmarks_session_key` CHECK (schema 7); the app server also builds
 * PostgREST filters from these, so the character set stays URL-safe.
 */
export const BOOKMARK_KEY_RE = /^[A-Za-z0-9_.:-]{1,100}\/[A-Za-z0-9_.:-]{1,99}$/;

/** The festival-project key of one bookmarked session, or null when the ids cannot form one. */
export function bookmarkKey(sectionId: string, sessionId: string): string | null {
  const key = `${sectionId}/${sessionId}`;
  return BOOKMARK_KEY_RE.test(key) ? key : null;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    formatters.set(timeZone, formatter);
  }
  return formatter;
}

/** Whether `value` is an IANA time zone this runtime knows (unset, "", or unknown → false). */
export function isValidTimeZone(value: unknown): value is string {
  if (typeof value !== "string" || value.trim() === "" || value.length > 64) return false;
  try {
    formatterFor(value);
    return true;
  } catch {
    return false;
  }
}

/**
 * Whether a page reminds attendees before their bookmarked sessions: the Notifications
 * and My schedule plugins `ready` (server/shared/app-plugins.ts — app mode, switches,
 * a valid app backend and push key) and a valid festival time zone. The ONE rule:
 * the app's `resolveAppConfig().reminders` (bookmark mirroring) and the export's
 * reminder plan (reminder-plan.ts) both read it.
 */
export function remindersReady(
  plugins: { readonly notifications: { readonly ready: boolean }; readonly my_schedule: { readonly ready: boolean } },
  timeZone: unknown,
): boolean {
  return plugins.notifications.ready && plugins.my_schedule.ready && isValidTimeZone(timeZone);
}

interface WallClock {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function wallClock(instant: number, timeZone: string): WallClock {
  const parts: Record<string, number> = {};
  for (const part of formatterFor(timeZone).formatToParts(new Date(instant))) {
    if (part.type !== "literal") parts[part.type] = Number(part.value);
  }
  return {
    year: parts.year ?? 0,
    month: parts.month ?? 1,
    day: parts.day ?? 1,
    // Some engines still print midnight as "24" despite h23.
    hour: (parts.hour ?? 0) % 24,
    minute: parts.minute ?? 0,
    second: parts.second ?? 0,
  };
}

/** The zone's UTC offset at `instant`, in milliseconds (Madrid in summer: +2 h). */
function offsetAt(instant: number, timeZone: string): number {
  const w = wallClock(instant, timeZone);
  const asUtc = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second);
  return asUtc - Math.floor(instant / 1000) * 1000;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Minutes since local midnight at `instant` in `timeZone`. */
function zonedMinutes(instant: number, timeZone: string): number {
  const w = wallClock(instant, timeZone);
  return w.hour * 60 + w.minute;
}

/** The calendar date (`YYYY-MM-DD`) at `instant` in `timeZone`. */
export function zonedIsoDate(instant: Date | number, timeZone: string): string {
  const w = wallClock(typeof instant === "number" ? instant : instant.getTime(), timeZone);
  return `${String(w.year).padStart(4, "0")}-${pad(w.month)}-${pad(w.day)}`;
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const HH_MM = /^(\d{1,2}):(\d{2})$/;
const HOUR_MS = 60 * 60 * 1000;

/**
 * The instant (epoch ms) of local `date` (`YYYY-MM-DD`) at `time` (`HH:MM`) in
 * `timeZone`, or null for a malformed date/time or an unknown zone. DST: see the
 * file header (gap → forward, overlap → earlier).
 */
export function zonedTimeToInstant(date: string, time: string, timeZone: string): number | null {
  const d = ISO_DATE.exec(date.trim());
  const t = HH_MM.exec(time.trim());
  if (!d || !t || !isValidTimeZone(timeZone)) return null;
  const [year, month, day, hour, minute] = [Number(d[1]), Number(d[2]), Number(d[3]), Number(t[1]), Number(t[2])];
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) return null;
  // The wall-clock time read as if it were UTC; every real instant is this minus the offset then in force.
  const wall = Date.UTC(year, month - 1, day, hour, minute);
  const check = new Date(wall);
  if (check.getUTCDate() !== day || check.getUTCMonth() !== month - 1) return null; // 2026-02-30
  // The offsets in force around that wall time (a transition sits between them, if any).
  const before = offsetAt(wall - 12 * HOUR_MS, timeZone);
  const after = offsetAt(wall + 12 * HOUR_MS, timeZone);
  const candidates = [...new Set([before, after])]
    .map((offset) => wall - offset)
    .filter((instant) => wall - offsetAt(instant, timeZone) === instant)
    .sort((a, b) => a - b);
  // Overlap: two instants show this wall time → the earlier. Plain time: the one.
  if (candidates.length > 0) return candidates[0] ?? null;
  // Gap: the wall time never shows; read it with the offset from before the jump.
  return wall - before;
}

/** `date` (`YYYY-MM-DD`) plus `days` calendar days. */
export function addDays(date: string, days: number): string {
  const d = ISO_DATE.exec(date);
  if (!d) return date;
  const next = new Date(Date.UTC(Number(d[1]), Number(d[2]) - 1, Number(d[3]) + days));
  return `${String(next.getUTCFullYear()).padStart(4, "0")}-${pad(next.getUTCMonth() + 1)}-${pad(next.getUTCDate())}`;
}

const DAY_MINUTES = 24 * 60;
/** One past the last clock time a festival night can be written with: `29:59` (05:59 the next morning, counted on from midnight). */
const FESTIVAL_NIGHT_END_MINUTES = DAY_MINUTES + DAY_ROLLOVER_MINUTES;

/**
 * THE reading of a schedule clock time (`HH:MM`) on its festival day, in minutes since
 * that day's midnight: a start before {@link DAY_ROLLOVER_MINUTES} belongs to the same
 * festival night, so it counts on past midnight (`00:30` → 1470), and the past-midnight
 * spelling some imports use reads the same (`24:30` → 1470, up to `29:59`). Undefined for
 * anything else (`TBA`, `10:75`, `30:00`). The app's schedule order (`sortMinutes` in
 * `src/lib/public/schedule.ts`) and the reminder instants ({@link sessionStartInstant})
 * both read times through this, so a session the app shows at a time always gets its
 * reminder (ARCH-SCHED-12).
 */
export function festivalMinutes(time: string | undefined): number | undefined {
  const t = HH_MM.exec(time?.trim() ?? "");
  if (!t) return undefined;
  const minute = Number(t[2]);
  const minutes = Number(t[1]) * 60 + minute;
  if (minute > 59 || minutes >= FESTIVAL_NIGHT_END_MINUTES) return undefined;
  return minutes < DAY_ROLLOVER_MINUTES ? minutes + DAY_MINUTES : minutes;
}

/**
 * When a session on festival day `dayDate` starting at `start` (`HH:MM`, read by
 * {@link festivalMinutes}) begins, as an instant: a start before
 * {@link DAY_ROLLOVER_MINUTES}, or one written past midnight (`24:30`), belongs to that
 * festival night, i.e. the next calendar day (Friday's 01:30 party is Saturday 01:30).
 * Null without a valid date, time or zone.
 */
export function sessionStartInstant(dayDate: string | undefined, start: string | undefined, timeZone: string): number | null {
  const minutes = festivalMinutes(start);
  if (!dayDate || minutes === undefined) return null;
  const clock = minutes % DAY_MINUTES;
  const date = minutes >= DAY_MINUTES ? addDays(dayDate.trim(), 1) : dayDate.trim();
  return zonedTimeToInstant(date, `${pad(Math.floor(clock / 60))}:${pad(clock % 60)}`, timeZone);
}

/**
 * The festival date (`YYYY-MM-DD`) at `instant` — what "today" means for a schedule:
 * wall-clock times before {@link DAY_ROLLOVER_MINUTES} still belong to the previous
 * festival night, so 00:30 on Saturday is Friday's night. Read on the wall clock (not
 * "minus six hours"), so a DST change between midnight and 06:00 cannot shift it.
 * `timeZone` unset or unknown → the runtime's own zone (the visitor's date).
 */
export function festivalDate(instant: Date | number, timeZone?: string): string {
  const at = typeof instant === "number" ? instant : instant.getTime();
  if (isValidTimeZone(timeZone)) {
    const date = zonedIsoDate(at, timeZone);
    return zonedMinutes(at, timeZone) < DAY_ROLLOVER_MINUTES ? addDays(date, -1) : date;
  }
  const d = new Date(at);
  const date = `${String(d.getFullYear()).padStart(4, "0")}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return d.getHours() * 60 + d.getMinutes() < DAY_ROLLOVER_MINUTES ? addDays(date, -1) : date;
}
