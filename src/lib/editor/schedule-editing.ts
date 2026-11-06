/**
 * @file schedule-editing.ts
 * @description Pure helpers behind the editor's Schedule tab: locate the page's
 * schedule sections, build the starter content for a new schedule page, and
 * produce the content patches for structural edits (adding a session with
 * sensible defaults, deleting a day together with its sessions). Every function
 * returns a new value — callers write it through `updateSectionContent`.
 *
 * Ids: the tab reads every list with the ids the published app reads
 * (`positionalSectionItemIds`, the shared `scheduleItemIds` rule: the stored id
 * trimmed, else `session-3`…, never a duplicate) and session references trimmed. So
 * a schedule still holding id-less items (imported into a live doc before imports
 * assigned the app's ids) shows its sessions, and the first edit of a list stores the ids the
 * app already uses instead of shifting them.
 */
import { ALL_ROOMS } from "@/lib/public/schedule";
import { positionalSectionItemIds } from "@shared/page-normalization";
import { festivalMinutes } from "@shared/session-reminders";
import { isRecord } from "@shared/record";
import { pad2 } from "@/lib/utils";
import type {
  Page,
  ScheduleCategory,
  ScheduleDay,
  ScheduleLevel,
  ScheduleTeam,
  ScheduleArtist,
  ScheduleRoom,
  ScheduleSession,
  Section,
} from "@/types";

export interface ScheduleContent {
  days: ScheduleDay[];
  rooms: ScheduleRoom[];
  categories: ScheduleCategory[];
  levels: ScheduleLevel[];
  sessions: ScheduleSession[];
  teams: ScheduleTeam[];
  artists: ScheduleArtist[];
}

function records<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value.filter(isRecord) as T[]) : [];
}

/** The page's schedule sections, in page order. */
export function scheduleSections(page: Page | null | undefined): Section[] {
  return (page?.sections ?? [])
    .filter((s) => s.type === "schedule")
    .sort((a, b) => a.sort_order - b.sort_order);
}

/** Read the editable lists out of a schedule section's content bag, with the app's ids (see the file header). */
export function readScheduleContent(raw: Record<string, unknown>): ScheduleContent {
  const content = positionalSectionItemIds(raw);
  return {
    days: records<ScheduleDay>(content.days),
    rooms: records<ScheduleRoom>(content.rooms),
    categories: records<ScheduleCategory>(content.categories),
    levels: records<ScheduleLevel>(content.levels),
    sessions: records<ScheduleSession>(content.sessions),
    teams: records<ScheduleTeam>(content.teams),
    artists: records<ScheduleArtist>(content.artists),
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

/** Generic starter levels (the original app's Open Level / Intermediate / …, trimmed to the common three). */
export const STARTER_LEVELS: readonly string[] = ["Open level", "Intermediate", "Advanced"];

/** Content for a brand-new schedule: one day, one room, the starter categories and levels. */
export function starterScheduleContent(newId: () => string = () => crypto.randomUUID()): ScheduleContent {
  return {
    days: [{ id: newId(), label: "Day 1", date: "" }],
    rooms: [{ id: newId(), name: "Room 1" }],
    categories: STARTER_CATEGORIES.map((label, i) => ({ id: newId(), label, color: SCHEDULE_PALETTE[i] })),
    // Level colours continue the palette after the categories so no two starter items share one.
    levels: STARTER_LEVELS.map((label, i) => ({ id: newId(), label, color: SCHEDULE_PALETTE[STARTER_CATEGORIES.length + i] })),
    sessions: [],
    teams: [],
    artists: [],
  };
}

/**
 * A stored schedule time as `<input type="time">` can show it (`HH:MM`, 00–23): the
 * browser blanks anything else, so `24:30` (past-midnight spelling) shows as `00:30`
 * and `9:00` as `09:00` — the same time under the shared `festivalMinutes` reading
 * (before 06:00 = the same festival night), so writing it back changes nothing in the
 * app or the reminders. "" when unset or not a time (`TBA`); the stored value is only
 * replaced when the organiser edits the field.
 */
export function timeInputValue(time: string | undefined): string {
  const minutes = festivalMinutes(time);
  if (minutes === undefined) return "";
  const clock = minutes % (24 * 60);
  return `${pad2(Math.floor(clock / 60))}:${pad2(clock % 60)}`;
}

/**
 * A new session for `dayId`: starts when the day's last session ends, in the
 * first room, with the first category — the common "next slot" case. A copied time
 * is written as the time input shows it ({@link timeInputValue}).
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
    start: timeInputValue(last?.end ?? last?.start) || (last?.end ?? last?.start ?? ""),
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

/** Patch removing a level and unlinking its sessions (they stay in the schedule). */
export function removeLevelPatch(content: ScheduleContent, levelId: string): Pick<ScheduleContent, "levels" | "sessions"> {
  return {
    levels: content.levels.filter((l) => l.id !== levelId),
    sessions: content.sessions.map((s) => (s.levelId === levelId ? { ...s, levelId: "" } : s)),
  };
}

/** Patch removing a category and unlinking its sessions (they stay in the schedule). */
export function removeCategoryPatch(content: ScheduleContent, categoryId: string): Pick<ScheduleContent, "categories" | "sessions"> {
  return {
    categories: content.categories.filter((c) => c.id !== categoryId),
    sessions: content.sessions.map((s) => (s.categoryId === categoryId ? { ...s, categoryId: "" } : s)),
  };
}

/** Patch removing a team and unlinking its sessions (they stay in the schedule). */
export function removeTeamPatch(content: ScheduleContent, teamId: string): Pick<ScheduleContent, "teams" | "sessions"> {
  return {
    teams: content.teams.filter((f) => f.id !== teamId),
    sessions: content.sessions.map((s) => (s.teamId === teamId ? { ...s, teamId: "" } : s)),
  };
}

/** Row meta for the session list: "10:00-11:00 · Room 1 · Workshop · Open level". */
export function sessionRowMeta(session: ScheduleSession, content: ScheduleContent, allRoomsLabel: string): string {
  const time = session.timeLabel?.trim()
    || (session.start && session.end ? `${session.start}-${session.end}` : session.start ?? "");
  const room = session.roomId && session.roomId !== ALL_ROOMS
    ? content.rooms.find((r) => r.id === session.roomId)?.name
    : allRoomsLabel;
  const category = content.categories.find((c) => c.id === session.categoryId)?.label;
  const team = content.teams.find((f) => f.id === session.teamId)?.name;
  const level = content.levels.find((l) => l.id === session.levelId)?.label;
  return [time, room, team ?? category, level].filter(Boolean).join(" · ");
}
