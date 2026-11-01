/**
 * @file schedule-style.ts
 * @description Shared look-and-feel constants and tiny helpers for the Schedule
 * section's split components (cards, dialog, day grid, legend): heading font,
 * readable text shadow, the grid's plan options, the stagger geometry and the
 * category colour resolver. Export-safe.
 */
import type { PublicScheduleCategory } from "@/lib/public/schedule";
import { categoryColour, type ScheduleDayPlanOptions } from "@/lib/public/schedule-plan";

export const HEADING_FONT = { fontFamily: "var(--font-heading)" } as const;
export const READABLE_SHADOW = "0 1px 3px rgb(0 0 0 / 0.55)";
/**
 * The grid's plan options: track headers read from any row of a track block, and
 * uncoloured sessions on the theme's primary (the poster differs on both — see
 * `schedule-plan.ts`).
 */
export const GRID_PLAN: Pick<ScheduleDayPlanOptions, "primaryColour"> = { primaryColour: "var(--primary)" };

/**
 * Vertical misalignment per minute: a card that starts after its row sits that
 * much lower (10:15 beside 10:00 → 30px; the stagger limit keeps it at ≤ 60px)
 * and a card that ends before the row's latest end stops that much higher.
 */
export const STAGGER_PX_PER_MINUTE = 2;
/** The gap above a lowered card holds its start time, so it is never thinner than that label. */
export const START_LABEL_PX = 20;

export function gridColumns(count: number) {
  return { gridTemplateColumns: `repeat(${String(count)}, minmax(0, 1fr))` };
}

export function categoryColor(category: PublicScheduleCategory | undefined): string {
  return categoryColour(category, GRID_PLAN);
}
