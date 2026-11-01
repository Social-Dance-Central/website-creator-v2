/**
 * @file ScheduleLegend.tsx
 * @description The Schedule section's category legend pinned to the bottom of the
 * screen. `useScheduleLegendMinHeight` makes the section root at least as tall as
 * the viewport below its top edge, so with few cards (or a filter leaving none) the
 * legend is pushed to the bottom; on long days `sticky` pins it. Measured in the
 * root's own window (the editor preview is an iframe). `ScheduleLegend` renders the
 * spacer + the legend itself. Export-safe.
 */
import { useLayoutEffect, type RefObject } from "react";
import type { PublicScheduleCategory } from "@/lib/public/schedule";
import { categoryColor } from "./schedule-style";

export function useScheduleLegendMinHeight(rootRef: RefObject<HTMLDivElement | null>, showLegend: boolean): void {
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root || !showLegend) return;
    const win = root.ownerDocument.defaultView ?? window;
    const apply = () => {
      const top = root.getBoundingClientRect().top + win.scrollY;
      root.style.minHeight = `${String(Math.max(0, Math.round(win.innerHeight - top)))}px`;
    };
    apply();
    win.addEventListener("resize", apply);
    return () => {
      win.removeEventListener("resize", apply);
      root.style.minHeight = "";
    };
  }, [rootRef, showLegend]);
}

/** Categories shown in the legend: not hidden, with a label. */
export function legendCategories(categories: readonly PublicScheduleCategory[]): PublicScheduleCategory[] {
  return categories.filter((c) => !c.hideInLegend && c.label.trim());
}

export function ScheduleLegend({ legend }: { legend: readonly PublicScheduleCategory[] }) {
  return (
    <>
      <div className="h-6 shrink-0" aria-hidden />
      <div
        data-schedule-legend
        className="sticky bottom-0 z-10 -mx-3 mt-auto border-t border-white/10 bg-background/95 px-3 py-3 backdrop-blur-md"
      >
        <ul className="mx-auto grid max-w-md grid-cols-3 gap-x-3 gap-y-2 text-[10px]">
          {legend.map((c) => (
            <li key={c.id} className="flex items-center gap-1.5">
              <span className="h-3 w-6 shrink-0 rounded" style={{ backgroundColor: categoryColor(c) }} aria-hidden />
              <span className="uppercase text-muted-foreground">{c.label}</span>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
