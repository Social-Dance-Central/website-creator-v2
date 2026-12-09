/**
 * @file class-schedule-schema.ts
 * @description Schema.org JSON-LD for the Weekly classes sections of one route: one
 * `ItemList` whose items are `DanceEvent`s (a class on a date, from the baked Bueno weeks)
 * or `Course`s with a weekly `Schedule` (a class typed by hand, which has no date).
 *
 * Built from what was baked at publish, never from the live week, so the prerendered head
 * and the client hook emit the same block. Pure and export-safe.
 */
import type { ClassItem } from "@shared/bueno-classes";
import { zonedTimeToInstant } from "@shared/session-reminders";
import { classSource, readClassSnapshot, readManualClasses } from "@/lib/public/class-schedule";
import type { Section } from "@/types";

type Json = Record<string, unknown>;

/** Enough for two full weeks of a busy school; keeps the page head small. */
const MAX_ITEMS = 60;

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;

/** `2026-12-08T19:10+01:00`; without a zone, the local time alone (also valid ISO 8601). */
function isoDateTime(date: string, time: string, timeZone: string): string {
  const instant = zonedTimeToInstant(date, time, timeZone);
  if (instant === null) return `${date}T${time}`;
  const minutes = Math.round((Date.parse(`${date}T${time}:00Z`) - instant) / 60_000);
  const abs = Math.abs(minutes);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date}T${time}${minutes < 0 ? "-" : "+"}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

function place(item: ClassItem): Json | null {
  const name = [item.venue, item.room].filter(Boolean).join(", ");
  const address: Json = {
    "@type": "PostalAddress",
    ...(item.address ? { streetAddress: item.address } : {}),
    ...(item.city ? { addressLocality: item.city } : {}),
  };
  const hasAddress = Boolean(item.address || item.city);
  if (!name && !hasAddress) return null;
  return { "@type": "Place", ...(name ? { name } : {}), ...(hasAddress ? { address } : {}) };
}

function classSchema(item: ClassItem, timeZone: string, organizer: string): Json {
  const location = place(item);
  const people = item.teachers.map((name) => ({ "@type": "Person", name }));
  const shared: Json = {
    name: item.title,
    description: item.description || [item.style, item.level].filter(Boolean).join(", ") || item.title,
    ...(item.url ? { url: item.url } : {}),
  };
  const provider = organizer ? { "@type": "Organization", name: organizer } : null;
  if (item.date) {
    // A class that ends after midnight ends the next day; Bueno gives only same-day classes a later end.
    return {
      "@type": "DanceEvent",
      ...shared,
      startDate: isoDateTime(item.date, item.start, timeZone),
      ...(item.end > item.start ? { endDate: isoDateTime(item.date, item.end, timeZone) } : {}),
      eventStatus: `https://schema.org/${item.cancelled ? "EventCancelled" : "EventScheduled"}`,
      eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
      ...(location ? { location } : {}),
      ...(people.length > 0 ? { performer: people } : {}),
      ...(provider ? { organizer: provider } : {}),
    };
  }
  return {
    "@type": "Course",
    ...shared,
    ...(provider ? { provider } : {}),
    hasCourseInstance: {
      "@type": "CourseInstance",
      courseMode: "Onsite",
      courseSchedule: {
        "@type": "Schedule",
        repeatFrequency: "P1W",
        byDay: `https://schema.org/${DAYS[item.weekday - 1] ?? "Monday"}`,
        startTime: item.start,
        ...(item.end ? { endTime: item.end } : {}),
      },
      ...(location ? { location } : {}),
      ...(people.length > 0 ? { instructor: people } : {}),
    },
  };
}

/** The route's classes as one `ItemList`, or null when no visible section has any. */
export function buildClassListSchema(sections: readonly Section[], organizer: string): Json | null {
  const items = sections.flatMap((section) => {
    if (!section.show || section.type !== "class_schedule") return [];
    const content = section.content as Json | undefined ?? {};
    const { isBueno, schoolId } = classSource(content);
    if (!isBueno) return readManualClasses(content.classes).map((c) => classSchema(c, "", organizer));
    const snapshot = readClassSnapshot(content.class_snapshot, schoolId);
    return (snapshot?.classes ?? []).map((c) => classSchema(c, snapshot?.timeZone ?? "", organizer));
  }).slice(0, MAX_ITEMS);
  if (items.length === 0) return null;
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    itemListElement: items.map((item, i) => ({ "@type": "ListItem", position: i + 1, item })),
  };
}
