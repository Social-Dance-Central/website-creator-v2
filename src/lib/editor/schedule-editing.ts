/**
 * @file schedule-editing.ts
 * @description Pure helpers behind the editor's Schedule tab: locate the page's
 * schedule sections, build the starter content for a new schedule page, and
 * produce the content patches for structural edits (adding a session with
 * sensible defaults, deleting a day together with its sessions). Every function
 * returns a new value — callers write it through `updateSectionContent`.
 */
import { ALL_ROOMS } from "@/lib/public/schedule";
import type {
  Page,
  ScheduleCategory,
  ScheduleDay,
  ScheduleRoom,
  ScheduleSession,
  Section,
} from "@/types";

export interface ScheduleContent {
  days: ScheduleDay[];
  rooms: ScheduleRoom[];
  categories: ScheduleCategory[];
  sessions: ScheduleSession[];
}

function records<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value.filter((v) => typeof v === "object" && v !== null) as T[]) : [];
}

/** The page's schedule sections, in page order. */
export function scheduleSections(page: Page | null | undefined): Section[] {
  return (page?.sections ?? [])
    .filter((s) => s.type === "schedule")
    .sort((a, b) => a.sort_order - b.sort_order);
}

/** Read the editable lists out of a schedule section's content bag. */
export function readScheduleContent(content: Record<string, unknown>): ScheduleContent {
  return {
    days: records<ScheduleDay>(content.days),
    rooms: records<ScheduleRoom>(content.rooms),
    categories: records<ScheduleCategory>(content.categories),
    sessions: records<ScheduleSession>(content.sessions),
  };
}

/** Starter categories: the festival-app colour set (editable afterwards). */
export const STARTER_CATEGORIES: readonly { label: string; color: string; hideInLegend?: boolean }[] = [
  { label: "Workshop", color: "#4B36A0" },
  { label: "Partnerwork", color: "#175EA0" },
  { label: "Wellness", color: "#176A75" },
  { label: "Party", color: "#762D76" },
  { label: "Special Event", color: "#363E63", hideInLegend: true },
];

/** Content for a brand-new schedule: one day, one room, the starter categories. */
export function starterScheduleContent(newId: () => string = () => crypto.randomUUID()): ScheduleContent {
  return {
    days: [{ id: newId(), label: "Friday", date: "" }],
    rooms: [{ id: newId(), name: "Room 1" }],
    categories: STARTER_CATEGORIES.map((c) => ({ ...c, id: newId() })),
    sessions: [],
  };
}

/**
 * A new session for `dayId`: starts when the day's last session ends, in the
 * first room, with the first category — the common "next slot" case.
 */
export function newSession(
  content: ScheduleContent,
  dayId: string,
  newId: () => string = () => crypto.randomUUID(),
): ScheduleSession {
  const last = content.sessions.filter((s) => s.dayId === dayId).at(-1);
  return {
    id: newId(),
    dayId,
    title: "",
    artists: "",
    start: last?.end ?? last?.start ?? "",
    end: "",
    roomId: content.rooms[0]?.id ?? ALL_ROOMS,
    categoryId: content.categories[0]?.id ?? "",
  };
}

/** Patch removing a day and every session on it (orphans would never render). */
export function removeDayPatch(content: ScheduleContent, dayId: string): Pick<ScheduleContent, "days" | "sessions"> {
  return {
    days: content.days.filter((d) => d.id !== dayId),
    sessions: content.sessions.filter((s) => s.dayId !== dayId),
  };
}

/** Row meta for the session list: "10:00-11:00 · Room 1 · Workshop". */
export function sessionRowMeta(session: ScheduleSession, content: ScheduleContent, allRoomsLabel: string): string {
  const time = session.timeLabel?.trim()
    || (session.start && session.end ? `${session.start}-${session.end}` : session.start ?? "");
  const room = session.roomId && session.roomId !== ALL_ROOMS
    ? content.rooms.find((r) => r.id === session.roomId)?.name
    : allRoomsLabel;
  const category = content.categories.find((c) => c.id === session.categoryId)?.label;
  return [time, room, category].filter(Boolean).join(" · ");
}
