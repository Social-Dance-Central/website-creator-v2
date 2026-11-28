/**
 * @file score-classes.ts
 * @description The rooms and classes the `/manage` points scanner offers (festival schema 21),
 * read from the published page's schedule (the same section the app shows,
 * `scheduleFromSections`' choice): every room that has sessions, an all-rooms session under
 * the all-rooms label, and each class with its start and end as instants in the festival's
 * time zone (`app_timezone`, else the phone's). A class is sent to the project as
 * `<schedule section id>/<session id>` (`bookmarkKey`), so one class is the same on every
 * phone; sessions without a day date or a start time cannot be scored and are left out, as
 * is any session set to give `0` points (a show, talk or tour: on the schedule, not scorable).
 * The scanner does not ask for the class (festival schema 22): a scan in a room is for the
 * class whose window contains the scan (`openClass`), none = no points. The window is 20
 * minutes either side of the start by default; a **party** (schema 31) is two scans instead
 * — an arrival one from the start to +30 min, and a closing one from the scheduled end to
 * +2 h (so the same person scores once on arriving and once at the end, with the night free
 * to run long). The closing scan carries a distinct `:close` ref so "already scored" allows
 * both. Pure and export-safe.
 */
import { bookmarkKey, isValidTimeZone, sessionStartInstant } from "@shared/session-reminders";
import { ALL_ROOMS, endMinutes, scheduleFromContent, sessionTime, sortMinutes } from "./schedule";

/** A session without an end time counts as this long. */
const DEFAULT_CLASS_MINUTES = 60;

export interface ScoreClassOption {
  /** `<schedule section id>/<session id>`. */
  sessionRef: string;
  /** What the scanner shows and the award's reason says: the artists and the title. */
  title: string;
  dayLabel: string;
  /** The festival date (`YYYY-MM-DD`) of its day. */
  date: string;
  /** "10:00 – 11:00". */
  time: string;
  /** The instant the window is anchored to: the session start, or (a party's closing scan)
   *  its scheduled end. */
  start: number;
  end: number;
  /** Points this session gives when scanned, when it overrides the festival's class
   *  points (the schedule's per-session `points`). Undefined = the normal class points.
   *  A `0`-point session never reaches here — it is dropped from the room. */
  points?: number;
  /** Minutes before `start` the scan window opens (default {@link SCORE_WINDOW_MINUTES};
   *  a party = 0). */
  before: number;
  /** Minutes after `start` the scan window closes (default {@link SCORE_WINDOW_MINUTES}; a
   *  party's arrival = 30, its closing = 120). */
  after: number;
}

/** A party's arrival scan runs from the start to this many minutes after. */
export const PARTY_ARRIVE_MINUTES = 30;
/** A party's closing scan runs from the scheduled end to this many minutes after (2 h margin). */
export const PARTY_CLOSE_MINUTES = 120;

export interface ScoreRoom {
  id: string;
  name: string;
  classes: ScoreClassOption[];
}

interface SectionLike {
  id?: string;
  type: string;
  sort_order?: number;
  show?: boolean;
  content?: unknown;
}

/** The festival's time zone, else the phone's (it is at the venue). */
export function scoreTimeZone(appTimeZone: string | null | undefined): string {
  return isValidTimeZone(appTimeZone) ? appTimeZone : Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** Rooms with their classes in schedule order (all-rooms last), each room's classes by start. */
export function scoreRooms(
  sections: readonly SectionLike[] | undefined,
  { timeZone, language, partyLabels }: { timeZone: string; language?: string; partyLabels?: { arrive: string; close: string } },
): ScoreRoom[] {
  const labels = partyLabels ?? { arrive: "Arrival", close: "Closing" };
  const schedules = [...(sections ?? [])].filter((s) => s.type === "schedule").sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  const section = schedules.find((s) => s.show !== false) ?? schedules[0];
  if (!section?.id) return [];
  const schedule = scheduleFromContent(section.content, { teams: false, mySchedule: false, timeZone, language });
  const days = new Map(schedule.days.map((d) => [d.id, d]));
  const rooms = new Map<string, ScoreRoom>([
    ...schedule.rooms.map((r) => [r.id, { id: r.id, name: r.name, classes: [] as ScoreClassOption[] }] as const),
    [ALL_ROOMS, { id: ALL_ROOMS, name: schedule.allRoomsLabel, classes: [] }],
  ]);
  for (const session of schedule.sessions) {
    const day = days.get(session.dayId);
    const sessionRef = bookmarkKey(section.id, session.id);
    const start = day?.date ? sessionStartInstant(day.date, session.start, timeZone) : null;
    const room = rooms.get(session.roomId);
    // A session set to give 0 points gives none: keep it on the schedule but out of the scanner.
    if (!day?.date || !sessionRef || start === null || !room || session.points === 0) continue;
    const startMinutes = sortMinutes(session.start) ?? 0;
    const endM = endMinutes(session);
    const length = (endM ?? startMinutes) - startMinutes;
    const lengthMs = (length > 0 ? length : DEFAULT_CLASS_MINUTES) * 60_000;
    const title = [session.artists, session.title].map((t) => t.trim()).filter(Boolean).join(" · ") || sessionTime(session);
    const points = typeof session.points === "number" ? session.points : undefined;
    const base = { dayLabel: day.label, date: day.date, time: sessionTime(session), points };
    if (session.party) {
      // Arrival: the start to +30 min.
      room.classes.push({
        ...base, sessionRef, title: `${title} · ${labels.arrive}`,
        start, end: start + PARTY_ARRIVE_MINUTES * 60_000, before: 0, after: PARTY_ARRIVE_MINUTES,
      });
      // Closing: the scheduled end to +2 h — only when the party has a real end time
      // (no end, or an end at/before the start, leaves `length` at 0). The closing scan can
      // give a different amount from the arrival (`closePoints`, e.g. 2 when arriving is 1);
      // unset keeps the arrival `points`.
      if (length > 0) {
        const close = start + lengthMs;
        const closePoints = typeof session.closePoints === "number" && session.closePoints >= 1 ? session.closePoints : base.points;
        room.classes.push({
          ...base, sessionRef: `${sessionRef}:close`, title: `${title} · ${labels.close}`,
          start: close, end: close + PARTY_CLOSE_MINUTES * 60_000, before: 0, after: PARTY_CLOSE_MINUTES,
          points: closePoints,
        });
      }
    } else {
      room.classes.push({
        ...base, sessionRef, title,
        start, end: start + lengthMs, before: SCORE_WINDOW_MINUTES, after: SCORE_WINDOW_MINUTES,
      });
    }
  }
  return [...rooms.values()]
    .filter((r) => r.classes.length > 0 && r.name.trim())
    .map((r) => ({ ...r, classes: r.classes.sort((a, b) => a.start - b.start) }));
}

/**
 * The default class window: points from this long before the start to this long after (the
 * `score_class()` check of festival schema 22 uses the same 20 minutes). A party overrides it.
 */
export const SCORE_WINDOW_MINUTES = 20;

type Windowed = Pick<ScoreClassOption, "start" | "before" | "after">;

/** When a class's scanning time opens and closes (its own `before`/`after`). */
export function scoreWindow(option: Windowed): { opens: number; closes: number } {
  return { opens: option.start - option.before * 60_000, closes: option.start + option.after * 60_000 };
}

/**
 * The class a scan in this room is for at `now`: one whose window contains now (the closest
 * start; on a tie, the later one). Undefined when the room has none: no points then.
 */
export function openClass<T extends Windowed>(classes: readonly T[], now: number): T | undefined {
  let best: T | undefined;
  for (const c of classes) {
    if (now < c.start - c.before * 60_000 || now > c.start + c.after * 60_000) continue;
    const distance = Math.abs(now - c.start);
    if (!best || distance < Math.abs(now - best.start) || (distance === Math.abs(now - best.start) && c.start > best.start)) best = c;
  }
  return best;
}

/** The room's next class whose scanning time has not opened yet (to say when points start again). */
export function nextClass<T extends Windowed>(classes: readonly T[], now: number): T | undefined {
  return classes.filter((c) => c.start - c.before * 60_000 > now).sort((a, b) => a.start - b.start)[0];
}
