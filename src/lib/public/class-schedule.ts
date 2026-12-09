/**
 * @file class-schedule.ts
 * @description Pure model of the Weekly classes section: reads the classes typed by hand and
 * the snapshot baked at publish (tolerantly: an exported site renders its stored JSON raw),
 * and derives the filter options, the filtered list and the per-day groups.
 *
 * Not the festival Schedule (`schedule.ts`): that one has fixed days and a room grid, and
 * feeds reminders, points and scores. This one is a school's week.
 *
 * Pure and export-safe (`src/lib/public`, auto-collected).
 */
import { compareClasses, parseBuenoSchoolId, type ClassItem, type ClassSnapshot } from "@shared/bueno-classes";
import { isRecord } from "@shared/record";
import { addDays, isValidTimeZone } from "@shared/session-reminders";

const str = (value: unknown): string => (typeof value === "string" ? value.trim() : "");
const TIME = /^([01]?\d|2[0-3]):([0-5]\d)$/;

function time(value: unknown): string {
  const m = TIME.exec(str(value));
  return m ? `${(m[1] ?? "").padStart(2, "0")}:${m[2] ?? ""}` : "";
}

/** Booking links are web addresses only (no `javascript:`); a bare domain gets https. */
function webUrl(value: unknown): string {
  const raw = str(value);
  if (!raw) return "";
  const url = /^[a-z][a-z\d+.-]*:/i.test(raw) ? raw : `https://${raw}`;
  return /^https?:\/\/\S+$/i.test(url) ? url : "";
}

/** The classes typed in the editor, in timetable order; a row without a name or a start time is not shown yet. */
export function readManualClasses(rows: unknown): ClassItem[] {
  if (!Array.isArray(rows)) return [];
  return (rows as unknown[]).flatMap((row, index): ClassItem[] => {
    if (!isRecord(row)) return [];
    const title = str(row.title);
    const start = time(row.start);
    const weekday = Number(row.weekday ?? 1);
    if (!title || !start || !Number.isInteger(weekday) || weekday < 1 || weekday > 7) return [];
    return [{
      id: str(row.id) || `class-${String(index)}`,
      weekday,
      start,
      end: time(row.end),
      title,
      style: str(row.style),
      level: str(row.level),
      type: str(row.type),
      teachers: str(row.teachers).split(/\s*[,&]\s*/).filter(Boolean),
      venue: str(row.venue),
      address: "",
      city: "",
      room: str(row.room),
      description: str(row.description),
      url: webUrl(row.url),
    }];
  }).sort(compareClasses);
}

const CLASS_TEXT_KEYS = [
  "id", "date", "start", "end", "title", "style", "level", "type", "venue", "address", "city", "room", "description", "url",
] as const satisfies readonly (keyof ClassItem)[];

/** Whether a stored row has every field the timetable and its JSON-LD read. */
function isBakedClass(row: unknown): row is ClassItem {
  return isRecord(row) && CLASS_TEXT_KEYS.every((key) => typeof row[key] === "string")
    && typeof row.weekday === "number"
    && Array.isArray(row.teachers) && row.teachers.every((name) => typeof name === "string");
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** The baked weeks, when they are this school's and readable; a malformed class is dropped. */
export function readClassSnapshot(value: unknown, schoolId: string | null): ClassSnapshot | null {
  if (!isRecord(value) || schoolId === null || value.schoolId !== schoolId) return null;
  const { from, to, timeZone, classes } = value;
  if (typeof from !== "string" || typeof to !== "string" || !ISO_DATE.test(from) || !ISO_DATE.test(to) || !Array.isArray(classes)) return null;
  return { schoolId, from, to, timeZone: isValidTimeZone(timeZone) ? timeZone : "", classes: (classes as unknown[]).filter(isBakedClass) };
}

/** What a section's content asks for, read in one place for the page and its JSON-LD. */
export function classSource(content: Record<string, unknown>): { schoolId: string | null; isBueno: boolean } {
  const isBueno = content.class_source === "bueno";
  return { isBueno, schoolId: isBueno ? parseBuenoSchoolId(content.bueno_school_id) : null };
}

/** The classes of the week that starts on `monday`. */
export function classesOfWeek(classes: readonly ClassItem[], monday: string): ClassItem[] {
  const sunday = addDays(monday, 6);
  return classes.filter((c) => c.date !== undefined && c.date >= monday && c.date <= sunday);
}

/** The filter dropdowns, in display order; each is also the name of its address-bar parameter. */
export const CLASS_FACETS = ["style", "level", "day", "location", "teacher", "type"] as const;
export type ClassFacet = (typeof CLASS_FACETS)[number];
export type ClassFilters = Partial<Record<ClassFacet, string>>;

function facetValues(item: ClassItem, facet: ClassFacet): string[] {
  switch (facet) {
    case "style": return [item.style];
    case "level": return [item.level];
    case "day": return [String(item.weekday)];
    case "location": return [item.venue || item.city];
    case "teacher": return item.teachers;
    case "type": return [item.type];
  }
}

/**
 * The choices of one dropdown: every value in `classes`, plus the active one when this week
 * does not have it (so the dropdown still says what is filtering). Alphabetical, except
 * levels, which follow the school's own order when it has one; days sort by number, Monday first.
 */
export function facetOptions(classes: readonly ClassItem[], facet: ClassFacet, active: string | undefined): string[] {
  const values = new Set(classes.flatMap((c) => facetValues(c, facet)).filter(Boolean));
  if (active) values.add(active);
  const order = new Map(facet === "level" ? classes.map((c) => [c.level, c.levelOrder ?? 0]) : []);
  return [...values].sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0) || a.localeCompare(b, "en"));
}

export function filterClasses(classes: readonly ClassItem[], filters: ClassFilters): ClassItem[] {
  return classes.filter((c) => CLASS_FACETS.every((facet) => {
    const wanted = filters[facet];
    return !wanted || facetValues(c, facet).includes(wanted);
  }));
}

/** Classes grouped by weekday, Monday first; empty days are left out. */
export function groupByDay(classes: readonly ClassItem[]): { weekday: number; date?: string; classes: ClassItem[] }[] {
  return [1, 2, 3, 4, 5, 6, 7].flatMap((weekday) => {
    const own = classes.filter((c) => c.weekday === weekday);
    return own.length > 0 ? [{ weekday, date: own[0]?.date, classes: own }] : [];
  });
}

/**
 * The address-bar prefix of one timetable: none for the page's first, so its links read
 * `?level=Improvers`; `2.` for the second, so two timetables never share a filter or a week.
 */
export function classParamPrefix(sections: readonly { id: string; type: string }[] | undefined, sectionId: string): string {
  const index = (sections ?? []).filter((s) => s.type === "class_schedule").findIndex((s) => s.id === sectionId);
  return index > 0 ? `${String(index + 1)}.` : "";
}

/** The filters in an address (`?level=Improvers&day=2`). */
export function readFilterParams(search: string, prefix = ""): ClassFilters {
  const params = new URLSearchParams(search);
  const filters: ClassFilters = {};
  for (const facet of CLASS_FACETS) {
    const value = params.get(prefix + facet)?.trim();
    if (value && value.length <= 80 && (facet !== "day" || /^[1-7]$/.test(value))) filters[facet] = value;
  }
  return filters;
}

/** `search` with these filters and week in it; every other parameter is kept. */
export function writeFilterParams(search: string, filters: ClassFilters, week: string | null, prefix = ""): string {
  const params = new URLSearchParams(search);
  for (const facet of CLASS_FACETS) {
    const value = filters[facet];
    if (value) params.set(prefix + facet, value);
    else params.delete(prefix + facet);
  }
  if (week) params.set(`${prefix}week`, week);
  else params.delete(`${prefix}week`);
  const text = params.toString();
  return text ? `?${text}` : "";
}
