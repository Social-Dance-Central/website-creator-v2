/**
 * @file use-schedule-list.ts
 * @description The list editing the Schedule tab's groups share (days, rooms,
 * categories, levels, teams, artists): reorder, append, patch-by-index and
 * delete-by-index, each written back as one whole-list patch through the panel's
 * `update` (the collaborative `updateSectionContent` path). Also the shared prop
 * types of the group bodies. Editor-only.
 */

/** Writes a patch into the edited schedule section's content bag. */
export type ScheduleUpdate = (patch: Record<string, unknown>) => void;

/** The list-valued keys of a schedule section's content that the groups edit. */
export type ScheduleListKey = "days" | "rooms" | "categories" | "levels" | "teams" | "artists";

export function reorder<T>(items: T[], from: number, to: number): T[] {
  const next = [...items];
  const [moved] = next.splice(from, 1);
  if (moved) next.splice(to, 0, moved);
  return next;
}

export function useScheduleList<T extends object>(items: T[], key: ScheduleListKey, update: ScheduleUpdate) {
  return {
    reorder: (from: number, to: number) => { update({ [key]: reorder(items, from, to) }); },
    add: (item: T) => { update({ [key]: [...items, item] }); },
    patchAt: (index: number, patch: Record<string, unknown>) => {
      update({ [key]: items.map((x, i) => (i === index ? { ...x, ...patch } : x)) });
    },
    removeAt: (index: number) => { update({ [key]: items.filter((_, i) => i !== index) }); },
  };
}
