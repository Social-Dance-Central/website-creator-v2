/**
 * @file ScheduleDayTabs.tsx
 * @description The Schedule section's day tabs, as the WAI-ARIA tabs pattern: a
 * `tablist` of `tab` buttons (roving tabindex; Left/Right/Home/End move focus
 * and select, mirrored in right-to-left pages) that control one `tabpanel`
 * (`dayPanelId`, rendered by the section around the day's content). Ids derive
 * from the section id so the prerendered and hydrated markup match. Export-safe.
 */
import { useRef, type KeyboardEvent } from "react";
import { cn } from "@/lib/utils";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { t } from "@/lib/public/ui-strings";
import { dayTabParts, type PublicScheduleDay } from "@/lib/public/schedule";

const GLOW_SHADOW = "0 0 24px color-mix(in srgb, var(--glow-color) 35%, transparent)";

/** Id of the tab button of a day. */
export const dayTabId = (sectionId: string, dayId: string): string => `${sectionId}-day-tab-${dayId}`;
/** Id of the tabpanel the tabs control. */
export const dayPanelId = (sectionId: string): string => `${sectionId}-day-panel`;

interface ScheduleDayTabsProps {
  sectionId: string;
  days: readonly PublicScheduleDay[];
  /** The selected day's id. */
  selectedId: string;
  onSelect: (id: string) => void;
}

export function ScheduleDayTabs({ sectionId, days, selectedId, onSelect }: ScheduleDayTabsProps) {
  const lang = usePublicLanguageCode();
  const tabs = useRef(new Map<string, HTMLButtonElement>());

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const index = days.findIndex((d) => d.id === selectedId);
    if (index < 0) return;
    const win = e.currentTarget.ownerDocument.defaultView;
    const rtl = win?.getComputedStyle(e.currentTarget).direction === "rtl";
    let next = index;
    if (e.key === "ArrowRight") next = index + (rtl ? -1 : 1);
    else if (e.key === "ArrowLeft") next = index + (rtl ? 1 : -1);
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = days.length - 1;
    else return;
    e.preventDefault();
    const target = days[(next + days.length) % days.length];
    if (!target) return;
    onSelect(target.id);
    tabs.current.get(target.id)?.focus();
  };

  return (
    <div
      role="tablist"
      aria-label={t("scheduleDayTabs", lang)}
      onKeyDown={onKeyDown}
      className="mb-6 flex flex-wrap justify-center gap-3"
    >
      {days.map((d) => {
        const { big, small } = dayTabParts(d);
        const active = d.id === selectedId;
        return (
          <button
            key={d.id}
            ref={(el) => {
              if (el) tabs.current.set(d.id, el);
              else tabs.current.delete(d.id);
            }}
            id={dayTabId(sectionId, d.id)}
            type="button"
            role="tab"
            aria-selected={active}
            aria-controls={dayPanelId(sectionId)}
            tabIndex={active ? 0 : -1}
            // The visible text is "28 SAT": the name keeps the label and the date number in it (WCAG 2.5.3 label in name).
            aria-label={big === d.label.trim() ? d.label : `${d.label} ${big}`}
            onClick={() => { onSelect(d.id); }}
            className={cn(
              "flex min-w-16 flex-col items-center rounded-2xl border px-5 py-2.5 transition-all hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 motion-reduce:transition-none",
              active
                ? "border-accent bg-accent/15 text-foreground"
                : "border-white/10 bg-muted text-muted-foreground",
            )}
            style={active ? { boxShadow: GLOW_SHADOW } : undefined}
          >
            {/* Body font: only headings (h1–h6) use the heading font. */}
            <span className="text-2xl font-bold">{big}</span>
            {small && <span className="text-xs font-semibold">{small}</span>}
          </button>
        );
      })}
    </div>
  );
}
