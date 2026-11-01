/**
 * @file ScheduleFilterBar.tsx
 * @description The Schedule section's filter row under the day tabs: the Level and
 * Category dropdowns (original-app style) and `FilterSelect`, the in-app listbox
 * behind each (a pill trigger and a listbox dropped under it — never the browser's
 * native picker, which ignores the site theme). Only one dropdown is open at a
 * time; Escape or a tap outside closes it. The section owns the filter values;
 * this renders them. Export-safe.
 */
import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

interface FilterOption {
  id: string;
  label: string;
  color?: string;
}

interface FilterSelectProps {
  /** Accessible name of the trigger and list ("Level"); `allLabel` is the "All …" option. */
  label: string;
  allLabel: string;
  value: string;
  options: readonly FilterOption[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChange: (id: string) => void;
}

/**
 * One filter dropdown, as in the original app: a pill trigger and an in-app
 * listbox dropped under it (absolute, inside the section — never the browser's
 * native picker, which ignores the site theme). Styled from the theme (card,
 * accent). The parent keeps a single open dropdown; Escape or a tap outside
 * closes it.
 */
function FilterSelect({ label, allLabel, value, options, open, onOpenChange, onChange }: FilterSelectProps) {
  const chosen = options.find((o) => o.id === value);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const doc = ref.current?.ownerDocument ?? document;
    const onPointerDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onOpenChange(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onOpenChange(false);
    };
    doc.addEventListener("pointerdown", onPointerDown);
    doc.addEventListener("keydown", onKeyDown);
    return () => {
      doc.removeEventListener("pointerdown", onPointerDown);
      doc.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onOpenChange]);
  const pick = (id: string) => {
    onChange(id);
    onOpenChange(false);
  };
  const option = (id: string, text: string, color?: string) => {
    const selected = id === value;
    return (
      <button
        key={id || "__all"}
        type="button"
        role="option"
        aria-selected={selected}
        onClick={() => { pick(id); }}
        className={cn(
          "flex w-full cursor-pointer items-center gap-2 px-4 py-3 text-left text-sm transition-colors hover:bg-foreground/5",
          selected ? "bg-accent/15 font-semibold text-foreground" : "text-card-foreground",
        )}
      >
        {color && <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: color }} aria-hidden />}
        <span className="min-w-0 flex-1">{text}</span>
      </button>
    );
  };
  return (
    <div ref={ref} className="relative min-w-0 flex-1">
      <button
        type="button"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => { onOpenChange(!open); }}
        className={cn(
          "flex w-full cursor-pointer items-center gap-2 rounded-xl border px-3.5 py-2.5 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2",
          chosen ? "border-accent bg-accent/15 font-bold text-foreground" : "border-white/10 bg-muted font-medium text-foreground",
        )}
      >
        {chosen?.color && (
          <span className="h-3 w-3 shrink-0 rounded-full border-2 border-white/50" style={{ backgroundColor: chosen.color }} aria-hidden />
        )}
        <span className="min-w-0 flex-1 truncate text-left">{chosen?.label || allLabel}</span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 opacity-70 transition-transform motion-reduce:transition-none", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <div
          role="listbox"
          aria-label={label}
          className="absolute left-0 right-0 top-full z-30 mt-1 overflow-hidden rounded-xl border border-white/10 bg-card text-card-foreground shadow-lg"
        >
          {option("", allLabel)}
          {options.map((o) => option(o.id, o.label, o.color))}
        </div>
      )}
    </div>
  );
}

interface ScheduleFilterBarProps {
  levelOptions: readonly FilterOption[];
  categoryOptions: readonly FilterOption[];
  /** The active (non-stale) choice; "" = All. */
  activeLevel: string;
  activeCategory: string;
  onLevelChange: (id: string) => void;
  onCategoryChange: (id: string) => void;
}

/** The Level + Category dropdown row (each shows only while it has options); renders nothing with neither. */
export function ScheduleFilterBar({ levelOptions, categoryOptions, activeLevel, activeCategory, onLevelChange, onCategoryChange }: ScheduleFilterBarProps) {
  // Which filter dropdown is open (one at a time, like the original app).
  const [openFilter, setOpenFilter] = useState<"level" | "category" | null>(null);
  if (levelOptions.length === 0 && categoryOptions.length === 0) return null;
  return (
    <div data-schedule-filters className="mx-auto mb-4 flex w-full max-w-md gap-2">
      {levelOptions.length > 0 && (
        <FilterSelect
          label="Level"
          allLabel="All levels"
          value={activeLevel}
          options={levelOptions}
          open={openFilter === "level"}
          onOpenChange={(o) => { setOpenFilter(o ? "level" : null); }}
          onChange={onLevelChange}
        />
      )}
      {categoryOptions.length > 0 && (
        <FilterSelect
          label="Category"
          allLabel="All categories"
          value={activeCategory}
          options={categoryOptions}
          open={openFilter === "category"}
          onOpenChange={(o) => { setOpenFilter(o ? "category" : null); }}
          onChange={onCategoryChange}
        />
      )}
    </div>
  );
}
