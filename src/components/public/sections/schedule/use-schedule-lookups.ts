/**
 * @file use-schedule-lookups.ts
 * @description Memoized id → category / level / team lookups for the Schedule
 * section's session cards, popup and share image: `categoryOf(session)`,
 * `levelOf(session)` and `teamOf(session)` resolve a session's optional
 * references (undefined when it has none or the target was deleted). Export-safe.
 */
import { useMemo } from "react";
import type {
  PublicSchedule,
  PublicScheduleCategory,
  PublicScheduleLevel,
  PublicScheduleSession,
  PublicScheduleTeam,
} from "@/lib/public/schedule";

export interface ScheduleLookups {
  categoryOf: (session: PublicScheduleSession) => PublicScheduleCategory | undefined;
  levelOf: (session: PublicScheduleSession) => PublicScheduleLevel | undefined;
  teamOf: (session: PublicScheduleSession) => PublicScheduleTeam | undefined;
}

export function useScheduleLookups(schedule: PublicSchedule): ScheduleLookups {
  const { categories, levels, teams } = schedule;
  const categoryById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const levelById = useMemo(() => new Map(levels.map((l) => [l.id, l])), [levels]);
  const teamById = useMemo(() => new Map(teams.map((f) => [f.id, f])), [teams]);
  return {
    categoryOf: (session) => (session.categoryId ? categoryById.get(session.categoryId) : undefined),
    levelOf: (session) => (session.levelId ? levelById.get(session.levelId) : undefined),
    teamOf: (session) => (session.teamId ? teamById.get(session.teamId) : undefined),
  };
}
