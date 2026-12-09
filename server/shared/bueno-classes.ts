/**
 * @file bueno-classes.ts
 * @description Reads a dance school's timetable from Bueno (bueno.nu, booking software for
 * dance schools) for the Weekly classes section. Used twice with the same code: the export
 * bakes the first weeks into the published page (`server/worker/services/class-snapshots.ts`)
 * and the visitor's browser then loads the live week (`use-bueno-week.ts`).
 *
 * The feed is the one Bueno's own web shop reads: public, no key, CORS open. It is NOT a
 * documented API and may change without notice, so nothing here trusts its shape: a row that
 * does not parse is dropped, and the callers keep working (baked weeks, link to Bueno) when
 * the feed fails. Only public timetable facts are kept. Registration counts, attendance
 * lists, teacher ids and gender are never copied.
 *
 * Only `BUENO_API` is ever fetched, with a numeric school id, so a pasted link can never
 * point the export worker at another host. DOM-free; ships in exports
 * (EXPORT_MANIFEST.sharedRegistryFiles).
 */
import { isRecord } from "./record.js";
import { addDays, isValidTimeZone } from "./session-reminders.js";

const BUENO_API = "https://api.bueno.nu";
const BUENO_SITE = "https://www.bueno.nu";

/** One class on one date (Bueno) or on one weekday (typed by hand: no `date`). */
export interface ClassItem {
  id: string;
  /** `YYYY-MM-DD`; unset = repeats every week. */
  date?: string;
  /** ISO weekday, 1 = Monday … 7 = Sunday. */
  weekday: number;
  /** `HH:MM`, the school's local time. */
  start: string;
  end: string;
  title: string;
  style: string;
  level: string;
  /** The school's own order of its levels (beginners first), when it has one. */
  levelOrder?: number;
  /** A Bueno type code (`COURSE`, `TRY_OUT`, …) or the editor's own words. */
  type: string;
  teachers: string[];
  venue: string;
  address: string;
  city: string;
  room: string;
  /** Plain text; line breaks kept. */
  description: string;
  /** Where to book; "" = no button. */
  url: string;
  cancelled?: boolean;
}

/** The weeks baked into a published page. */
export interface ClassSnapshot {
  schoolId: string;
  /** Monday of the first baked week. */
  from: string;
  /** Sunday of the last baked week. */
  to: string;
  /** The school's IANA zone; "" when Bueno did not say. */
  timeZone: string;
  classes: ClassItem[];
}

/** The school id in what the editor pasted: `999`, or any bueno.nu link that has `/school/999`. */
export function parseBuenoSchoolId(input: unknown): string | null {
  const text = typeof input === "number" ? String(input) : typeof input === "string" ? input.trim() : "";
  if (/^\d{1,9}$/.test(text)) return text;
  if (!/\bbueno\.nu\//i.test(text)) return null;
  return /\/school\/(\d{1,9})(?!\d)/i.exec(text)?.[1] ?? null;
}

/** The school's own schedule page on Bueno. */
export function buenoScheduleUrl(schoolId: string): string {
  return `${BUENO_SITE}/webshop/school/${schoolId}/schedule`;
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function field(value: unknown, key: string): string {
  return isRecord(value) ? text(value[key]).replace(/\s+/g, " ") : "";
}

/** ISO weekday of a `YYYY-MM-DD` date. */
export function isoWeekday(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay() || 7;
}

/** The Monday of the week `date` is in. */
export function mondayOf(date: string): string {
  return addDays(date, 1 - isoWeekday(date));
}

/** Bueno's `DD-MM-YYYY HH:mm` as `[YYYY-MM-DD, HH:MM]`; null for anything that is not a real date. */
function parseDateTime(value: unknown): [string, string] | null {
  const m = /^(\d{2})-(\d{2})-(\d{4}) ([01]\d|2[0-3]):([0-5]\d)/.exec(text(value));
  if (!m) return null;
  const date = `${m[3] ?? ""}-${m[2] ?? ""}-${m[1] ?? ""}`;
  // addDays(…, 0) rolls 31-02 over to March: a date that changes was never real.
  return addDays(date, 0) === date ? [date, `${m[4] ?? ""}:${m[5] ?? ""}`] : null;
}

/** One feed row: a class, "hidden" (the school does not show it) or null (unreadable). */
function toClassItem(entry: unknown, schoolId: string): ClassItem | "hidden" | null {
  if (!isRecord(entry)) return null;
  const id = entry.calendarEntryId;
  const start = parseDateTime(entry.startDateTime);
  const end = parseDateTime(entry.endDateTime);
  const status = text(entry.calendarEntryStatus);
  if (status === "CONCEPT" || status === "OFFLINE") return "hidden";
  if (typeof id !== "number" || !Number.isSafeInteger(id) || !start || !end) return null;
  if (status !== "ONLINE" && status !== "CANCELLED") return null;
  const style = field(entry.genre, "genre");
  const level = field(entry.level, "level");
  const levelOrder = isRecord(entry.level) ? entry.level.orderIndex : undefined;
  const title = field(entry, "formattedTitle") || field(entry, "title") || `${style} ${level}`.trim();
  if (!title) return null;
  return {
    id: String(id),
    date: start[0],
    weekday: isoWeekday(start[0]),
    start: start[1],
    end: end[1],
    title,
    style,
    level,
    ...(typeof levelOrder === "number" ? { levelOrder } : {}),
    type: text(entry.calendarEntryType),
    teachers: (Array.isArray(entry.employees) ? (entry.employees as unknown[]) : [])
      .map((e) => `${field(e, "firstName")} ${field(e, "lastName")}`.trim())
      .filter(Boolean),
    venue: field(entry.location, "locationName"),
    address: field(entry.location, "address"),
    city: field(entry.location, "city"),
    room: field(entry.room, "title"),
    description: text(entry.description),
    url: `${BUENO_SITE}/webshop/school/${schoolId}/schedule-detail/${String(id)}`,
    ...(status === "CANCELLED" ? { cancelled: true } : {}),
  };
}

/** Classes in the order a timetable reads: day, start time, title. */
export function compareClasses(a: ClassItem, b: ClassItem): number {
  const key = (c: ClassItem) => `${c.date ?? ""}|${String(c.weekday)}|${c.start}|${c.title}`;
  return key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0;
}

/**
 * Bueno's schedule answer as classes, in order. Throws when it is not a schedule, or when it
 * has rows and none can be read (the feed changed shape): an empty week would replace the
 * baked classes with "No classes".
 */
export function readBuenoSchedule(body: unknown, schoolId: string): ClassItem[] {
  if (!isRecord(body) || !Array.isArray(body.calendarEntries)) throw new Error("Unexpected Bueno schedule answer");
  const byId = new Map<string, ClassItem>();
  const entries = body.calendarEntries as unknown[];
  let unreadable = 0;
  for (const entry of entries) {
    const item = toClassItem(entry, schoolId);
    if (item === null) unreadable += 1;
    else if (item !== "hidden") byId.set(item.id, item);
  }
  if (entries.length > 0 && unreadable === entries.length) throw new Error("No Bueno class could be read");
  return [...byId.values()].sort(compareClasses);
}

async function getJson(path: string, signal: AbortSignal | undefined): Promise<unknown> {
  // `omit`: never send a visitor's own Bueno session along with their visit.
  const res = await fetch(`${BUENO_API}${path}`, { signal, credentials: "omit", redirect: "error" });
  if (!res.ok) throw new Error(`Bueno answered ${String(res.status)}`);
  return (await res.json()) as unknown;
}

/** Bueno's date parameter: `DD-MM-YYYY`. */
const buenoDate = (date: string) => date.split("-").reverse().join("-");

/** The school's classes from `from` to `to` (both `YYYY-MM-DD`, inclusive). */
export async function fetchBuenoClasses(schoolId: string, from: string, to: string, signal?: AbortSignal): Promise<ClassItem[]> {
  const query = `calendarEntryId=0&startDateTime=${buenoDate(from)}&endDateTime=${buenoDate(to)}`;
  return readBuenoSchedule(await getJson(`/webshop/school/${schoolId}/schedule?${query}`, signal), schoolId);
}

/** The school's IANA time zone, or "" when Bueno does not give a valid one. */
export async function fetchBuenoTimeZone(schoolId: string, signal?: AbortSignal): Promise<string> {
  const body = await getJson(`/webshop/school/${schoolId}`, signal);
  const zone = isRecord(body) && isRecord(body.school) ? body.school.timeZone : undefined;
  return isValidTimeZone(zone) ? zone : "";
}
