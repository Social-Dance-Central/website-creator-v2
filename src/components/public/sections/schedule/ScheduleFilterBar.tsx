/**
 * @file ScheduleFilterBar.tsx
 * @description The Schedule section's filter row under the day tabs: the Level and
 * Category dropdowns (original-app style), each a `FilterSelect` built on the
 * shared accessible `ui/select` (base-ui: arrow-key / Home / End / type-ahead
 * navigation, `aria-controls`, focus return) — not the browser's native picker,
 * which ignores the site theme. The popup is portalled into the page's themed root
 * and styled from the theme (card, accent), so it looks like the rest of the
 * schedule; the trigger shows the current choice, and its accessible name is
 * "Level: <choice>". The section owns the filter values; this renders them.
 * Export-safe.
 */
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { t } from "@/lib/public/ui-strings";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

interface FilterOption {
  id: string;
  label: string;
  color?: string;
}

/** The "All …" option's value (base-ui reserves "" / null for "no selection"). */
const ALL = "__all";

interface FilterSelectProps {
  /** Element-id stem (stable across prerender and hydration, unlike `useId`). */
  idStem: string;
  /** Visible-to-AT name of the control ("Level"); `allLabel` is the "All …" option. */
  label: string;
  allLabel: string;
  value: string;
  options: readonly FilterOption[];
  onChange: (id: string) => void;
}

/** The pill: an optional colour dot and the label. */
function Choice({ label, color, bordered = false }: { label: string; color?: string; bordered?: boolean }) {
  return (
    <>
      {color && (
        <span
          className={cn("h-3 w-3 shrink-0 rounded-full", bordered && "border-2 border-white/50")}
          style={{ backgroundColor: color }}
          aria-hidden
        />
      )}
      <span className="min-w-0 flex-1 text-left leading-tight">{label}</span>
    </>
  );
}

/**
 * One filter dropdown, as in the original app: a pill trigger and a listbox
 * dropped under it, styled from the theme.
 */
function FilterSelect({ idStem: id, label, allLabel, value, options, onChange }: FilterSelectProps) {
  const wrapper = useRef<HTMLDivElement>(null);
  // The themed root carries the theme CSS variables (document.body does not, and in
  // the editor preview it is also the wrong document), so the popup is portalled
  // into it. Resolved after mount, never on open: moving a popup's portal while it is
  // open remounts it, and the lost focus closes it.
  const [container, setContainer] = useState<HTMLElement | undefined>(undefined);
  useEffect(() => {
    setContainer(wrapper.current?.closest<HTMLElement>("[data-theme-root]") ?? undefined);
  }, []);
  const chosen = options.find((o) => o.id === value);
  return (
    <div ref={wrapper} className="relative min-w-0 flex-1">
      <Select
        id={`${id}-trigger`}
        value={chosen ? chosen.id : ALL}
        onValueChange={(next) => { onChange(next === ALL || next == null ? "" : next); }}
      >
        <SelectTrigger
          // "Level: Beginner" — the name carries the current choice instead of hiding it.
          aria-label={`${label}: ${chosen?.label || allLabel}`}
          className={cn(
            "h-full w-full cursor-pointer gap-2 whitespace-normal rounded-xl border px-3.5 py-2.5 text-sm text-foreground focus-visible:border-accent focus-visible:ring-accent/40 data-[size=default]:h-full *:data-[slot=select-value]:line-clamp-none data-popup-open:[&>svg]:rotate-180 [&>svg]:opacity-70 [&>svg]:transition-transform motion-reduce:[&>svg]:transition-none",
            chosen ? "border-accent bg-accent/15 font-bold" : "border-white/10 bg-muted font-medium",
          )}
        >
          <SelectValue className="min-w-0 flex-1">
            {/* One flex child: the select-value slot itself is a line-clamped box. */}
            {() => (
              <span className="flex items-center gap-2">
                <Choice label={chosen?.label || allLabel} color={chosen?.color} bordered />
              </span>
            )}
          </SelectValue>
        </SelectTrigger>
        <SelectContent
          container={container}
          alignItemWithTrigger={false}
          aria-label={label}
          className="rounded-xl border border-white/10 bg-card text-card-foreground shadow-lg ring-0"
        >
          {[{ id: ALL, label: allLabel, color: undefined as string | undefined }, ...options].map((o) => (
            <SelectItem
              key={o.id}
              value={o.id}
              className="cursor-pointer rounded-none px-4 py-3 text-sm text-card-foreground focus:bg-foreground/5 focus:text-card-foreground not-data-[variant=destructive]:focus:**:text-card-foreground data-selected:bg-accent/15 data-selected:font-semibold data-selected:text-foreground"
            >
              <Choice label={o.label} color={o.color} />
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

interface ScheduleFilterBarProps {
  /** The Schedule section's id (scopes the dropdowns' element ids). */
  sectionId: string;
  levelOptions: readonly FilterOption[];
  categoryOptions: readonly FilterOption[];
  /** The active (non-stale) choice; "" = All. */
  activeLevel: string;
  activeCategory: string;
  onLevelChange: (id: string) => void;
  onCategoryChange: (id: string) => void;
}

/** The Level + Category dropdown row (each shows only while it has options); renders nothing with neither. */
export function ScheduleFilterBar({ sectionId, levelOptions, categoryOptions, activeLevel, activeCategory, onLevelChange, onCategoryChange }: ScheduleFilterBarProps) {
  const lang = usePublicLanguageCode();
  if (levelOptions.length === 0 && categoryOptions.length === 0) return null;
  return (
    <div data-schedule-filters className="mx-auto mb-4 flex w-full max-w-md gap-2">
      {levelOptions.length > 0 && (
        <FilterSelect
          idStem={`${sectionId}-level`}
          label={t("scheduleLevel", lang)}
          allLabel={t("scheduleAllLevels", lang)}
          value={activeLevel}
          options={levelOptions}
          onChange={onLevelChange}
        />
      )}
      {categoryOptions.length > 0 && (
        <FilterSelect
          idStem={`${sectionId}-category`}
          label={t("scheduleCategory", lang)}
          allLabel={t("scheduleAllCategories", lang)}
          value={activeCategory}
          options={categoryOptions}
          onChange={onCategoryChange}
        />
      )}
    </div>
  );
}
