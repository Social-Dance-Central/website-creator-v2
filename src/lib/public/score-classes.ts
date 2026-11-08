/**
 * @file score-classes.ts
 * @description The rooms and classes the `/manage` points scanner offers (festival schema 21),
 * read from the published page's schedule (the same section the app shows,
 * `scheduleFromSections`' choice): every room that has sessions, an all-rooms session under
 * the all-rooms label, and each class with its start and end as instants in the festival's
 * time zone (`app_timezone`, else the phone's). A class is sent to the project as
 * `<schedule section id>/<session id>` (`bookmarkKey`), so one class is the same on every
 * phone; sessions without a day date or a start time cannot be scored and are left out.
 * Pure and export-safe.
 */
import { bookmarkKey, festivalDate, isValidTimeZone, sessionStartInstant } from "@shared/session-reminders";
import { ALL_ROOMS, endMinutes, scheduleFromContent, sessionTime, sortMinutes } from "./schedule";

/** A session without an end time counts as this long. */
const DEFAULT_CLASS_MINUTES = 60;
/** A class is "now" from this long before it starts. */
const NOW_EARLY_MS = 15 * 60_000;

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
    if (!day?.date || !sessionRef || start === null || !room) continue;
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
    });
  }
  return [...rooms.values()]
    .filter((r) => r.classes.length > 0 && r.name.trim())
    .map((r) => ({ ...r, classes: r.classes.sort((a, b) => a.start - b.start) }));
}

/**
 * The class on now: the one running (the latest started, when two overlap), else the next
 * one starting within a quarter of an hour. Undefined between classes.
 */
export function currentClass<T extends Pick<ScoreClassOption, "start" | "end">>(classes: readonly T[], now: number): T | undefined {
  const running = classes.filter((c) => c.start <= now && now < c.end).sort((a, b) => b.start - a.start)[0];
  return running ?? classes.filter((c) => c.start > now && c.start - now <= NOW_EARLY_MS).sort((a, b) => a.start - b.start)[0];
}

/** The classes of the festival's "today" (`festivalDate`), or every class when today has none. */
export function classesForToday(room: ScoreRoom, now: number, timeZone: string): { classes: ScoreClassOption[]; today: boolean } {
  const date = festivalDate(now, timeZone);
  const today = room.classes.filter((c) => c.date === date);
  return today.length > 0 ? { classes: today, today: true } : { classes: room.classes, today: false };
}
