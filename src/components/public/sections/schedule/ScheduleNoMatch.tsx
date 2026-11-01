/**
 * @file ScheduleNoMatch.tsx
 * @description Empty state of the Schedule section when the level/category
 * filters leave nothing (original app wording). Shared by the day grid and the
 * "my schedule" list. Export-safe.
 */
import { SlidersHorizontal } from "lucide-react";

export function NoMatch() {
  return (
    <div data-schedule-empty className="py-10 text-center text-muted-foreground">
      <SlidersHorizontal className="mx-auto mb-4 h-12 w-12" aria-hidden />
      <p className="font-medium">No sessions match your filters</p>
      <p className="mt-2 text-sm">Try another level or category</p>
    </div>
  );
}
