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
 * class whose start is within 20 minutes of the scan (`openClass`), none = no points.
 * Pure and export-safe.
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
  start: number;
  end: number;
  /** Points this session gives when scanned, when it overrides the festival's class
   *  points (the schedule's per-session `points`). Undefined = the normal class points.
   *  A `0`-point session never reaches here — it is dropped from the room. */
  points?: number;
}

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
  { timeZone, language }: { timeZone: string; language?: string },
): ScoreRoom[] {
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
    const length = (endMinutes(session) ?? startMinutes) - startMinutes;
    const title = [session.artists, session.title].map((t) => t.trim()).filter(Boolean).join(" · ") || sessionTime(session);
    room.classes.push({
      sessionRef,
      title,
      dayLabel: day.label,
      date: day.date,
      time: sessionTime(session),
      start,
      end: start + (length > 0 ? length : DEFAULT_CLASS_MINUTES) * 60_000,
      points: typeof session.points === "number" ? session.points : undefined,
    });
  }
  return [...rooms.values()]
    .filter((r) => r.classes.length > 0 && r.name.trim())
    .map((r) => ({ ...r, classes: r.classes.sort((a, b) => a.start - b.start) }));
}

/**
 * A class gives points from this long before it starts to this long after (the
 * `score_class()` check of festival schema 22 uses the same 20 minutes).
 */
export const SCORE_WINDOW_MINUTES = 20;
const WINDOW_MS = SCORE_WINDOW_MINUTES * 60_000;

/** When a class's scanning time opens and closes. */
export function scoreWindow(option: Pick<ScoreClassOption, "start">): { opens: number; closes: number } {
  return { opens: option.start - WINDOW_MS, closes: option.start + WINDOW_MS };
}

/**
 * The class a scan in this room is for at `now`: one whose start is within 20 minutes of now
 * (the closest start; on a tie, the later one). Undefined when the room has none: no points then.
 */
export function openClass<T extends Pick<ScoreClassOption, "start">>(classes: readonly T[], now: number): T | undefined {
  let best: T | undefined;
  for (const c of classes) {
    const distance = Math.abs(now - c.start);
    if (distance > WINDOW_MS) continue;
    if (!best || distance < Math.abs(now - best.start) || (distance === Math.abs(now - best.start) && c.start > best.start)) best = c;
  }
  return best;
}

/** The room's next class whose scanning time has not opened yet (to say when points start again). */
export function nextClass<T extends Pick<ScoreClassOption, "start">>(classes: readonly T[], now: number): T | undefined {
  return classes.filter((c) => c.start - WINDOW_MS > now).sort((a, b) => a.start - b.start)[0];
}
