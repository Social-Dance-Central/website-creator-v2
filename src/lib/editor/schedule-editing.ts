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
  ScheduleFaction,
  ScheduleRoom,
  ScheduleSession,
  Section,
} from "@/types";

export interface ScheduleContent {
  days: ScheduleDay[];
  rooms: ScheduleRoom[];
  categories: ScheduleCategory[];
  sessions: ScheduleSession[];
  factions: ScheduleFaction[];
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
    factions: records<ScheduleFaction>(content.factions),
  };
}

/**
 * Neutral default colours for new categories (and other coloured schedule items),
 * readable under white card text. Not tied to any event's branding — organisers
 * set their own colours in the editor.
 */
export const SCHEDULE_PALETTE: readonly string[] = [
  "#4F46E5", "#0E7490", "#B45309", "#BE185D", "#15803D", "#7C3AED", "#B91C1C", "#334155",
];

/** The first palette colour not already used, cycling when all are taken. */
export function nextPaletteColor(used: readonly (string | undefined)[]): string {
  const taken = new Set(used.map((c) => c?.toUpperCase()));
  return SCHEDULE_PALETTE.find((c) => !taken.has(c)) ?? SCHEDULE_PALETTE[used.length % SCHEDULE_PALETTE.length] ?? "#4F46E5";
}

/** Generic starter categories (renamed, recoloured or deleted in the editor). */
export const STARTER_CATEGORIES: readonly string[] = ["Workshop", "Social", "Party"];

/** Content for a brand-new schedule: one day, one room, the starter categories. */
export function starterScheduleContent(newId: () => string = () => crypto.randomUUID()): ScheduleContent {
  return {
    days: [{ id: newId(), label: "Day 1", date: "" }],
    rooms: [{ id: newId(), name: "Room 1" }],
    categories: STARTER_CATEGORIES.map((label, i) => ({ id: newId(), label, color: SCHEDULE_PALETTE[i] })),
    sessions: [],
    factions: [],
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

/** Patch removing a faction and unlinking its sessions (they stay in the schedule). */
export function removeFactionPatch(content: ScheduleContent, factionId: string): Pick<ScheduleContent, "factions" | "sessions"> {
  return {
    factions: content.factions.filter((f) => f.id !== factionId),
    sessions: content.sessions.map((s) => (s.factionId === factionId ? { ...s, factionId: "" } : s)),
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
  const faction = content.factions.find((f) => f.id === session.factionId)?.name;
  return [time, room, faction ?? category].filter(Boolean).join(" · ");
}
