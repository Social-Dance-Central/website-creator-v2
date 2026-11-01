/**
 * @file ScheduleSection.tsx
 * @description Festival-app schedule: day tabs (opening on today during the
 * festival, in the festival's time zone when the page sets one), a room grid of session cards coloured by category, a session popup,
 * "my schedule" bookmarks kept on the visitor's device (My schedule plugin, with
 * a share-as-Instagram-story button; the eye + edit buttons are portalled into the
 * app header's generic actions slot when the page has one, else an inline pill),
 * and a category legend pinned to the
 * bottom. Session cards show their artists' photos (Schedule tab → Artists)
 * cropped to the upper half of the body; the popup shows them whole. Sessions
 * carry an optional level (coloured badge on the card and popup); a filter row
 * under the day tabs — Level and Category dropdowns, as in the original app —
 * narrows the grid and the my-schedule list (Display → "Filters").
 * A generic festival-app schedule screen, styled
 * from the page theme (heading font, accent, glow, card colours). The data model
 * and all ordering rules live in `src/lib/public/schedule.ts`.
 *
 * This file is the composition and the public props: it owns the state (selected
 * day, filters, open popup, share/tutorial) and wires the sibling pieces —
 * `ScheduleFilterBar`, `ScheduleDayGrid`, `ScheduleMyList`, `ScheduleSessionCard`,
 * `ScheduleSessionDialog`, `ScheduleLegend` and the `use-schedule-*` hooks.
 * Export-safe.
 */
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Bookmark } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useScheduleBookmarks } from "@/hooks/public/use-schedule-bookmarks";
import { ScheduleHeaderButtons } from "./ScheduleHeaderButtons";
import { useScheduleMode } from "./use-schedule-mode";
import ShareScheduleDialog from "./ShareScheduleDialog";
import ScheduleTutorial from "./ScheduleTutorial";
import { ScheduleFilterBar } from "./ScheduleFilterBar";
import { ScheduleDayGrid } from "./ScheduleDayGrid";
import { ScheduleMyList } from "./ScheduleMyList";
import { SessionDialog } from "./ScheduleSessionDialog";
import { ScheduleLegend, legendCategories, useScheduleLegendMinHeight } from "./ScheduleLegend";
import { useScheduleHeaderSlot } from "./use-schedule-header-slot";
import { useScheduleTutorial } from "./use-schedule-tutorial";
import { useScheduleLookups } from "./use-schedule-lookups";
import { GRID_PLAN, categoryColor } from "./schedule-style";
import type { StoryImageSources } from "@/lib/public/schedule-share-image";
import { cn } from "@/lib/utils";
import { getSocialIcon } from "@/components/public/social-icons";
import { teamColor } from "@/lib/public/festival-style";
import { dayTabParts, initialDayId, type PublicSchedule } from "@/lib/public/schedule";
import { planScheduleDay } from "@/lib/public/schedule-plan";

interface ScheduleSectionProps {
  /** Built by `scheduleFromContent` (memoized) at the SectionRenderer boundary. */
  schedule: PublicSchedule;
  /** Scopes the visitor's bookmarks to this schedule. */
  sectionId: string;
  /** Shown above the title on the share image when there is no logo (the app name). */
  shareEyebrow?: string;
  /** Page logo + hero photo for the share image. */
  shareImages?: StoryImageSources;
  /** Show the first-visit "Plan your schedule!" popup (public pages only — never the editor preview). */
  tutorial?: boolean;
}

/** The inline "My schedule" pill (body font, like the day tabs). */
const PILL = "flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-semibold transition-colors";
const GLOW_SHADOW = "0 0 24px color-mix(in srgb, var(--glow-color) 35%, transparent)";

export default function ScheduleSection({ schedule, sectionId, shareEyebrow = "", shareImages, tutorial = false }: ScheduleSectionProps) {
  const { days, categories, levels, enableBookmarks, timeZone } = schedule;
  // undefined = no tab chosen yet → the first day. That is what the publish-time
  // prerender shows, so the hydrating render must show it too; today's festival day
  // is picked after mount (before paint), never during render.
  const [selectedDayId, setSelectedDayId] = useState<string | undefined>(undefined);
  useLayoutEffect(() => {
    if (selectedDayId !== undefined) return;
    const today = initialDayId(days, new Date(), timeZone);
    if (today !== undefined && today !== days[0]?.id) setSelectedDayId(today);
  }, [days, selectedDayId, timeZone]);
  // Filter row (original app: Level + Type dropdowns): "" = All.
  const [levelFilter, setLevelFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const { mode, toggleMine, toggleEdit } = useScheduleMode();
  const [openSessionId, setOpenSessionId] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [popupContainer, setPopupContainer] = useState<HTMLElement | undefined>(undefined);
  const rootRef = useRef<HTMLDivElement>(null);
  // Resolved on open (not on mount): the themed root carries the theme CSS
  // variables; document.body (the portal default) does not — and in the editor
  // preview it is also the right document (the preview iframe's).
  const themedRoot = () => rootRef.current?.closest<HTMLElement>("[data-theme-root]") ?? undefined;
  const openSession = (id: string) => {
    setPopupContainer(themedRoot());
    setOpenSessionId(id);
  };
  const openShare = () => {
    setPopupContainer(themedRoot());
    setShareOpen(true);
  };
  const { bookmarked, toggle } = useScheduleBookmarks(sectionId);

  // Legend always at the bottom of the screen (see ScheduleLegend).
  const showLegend = schedule.showLegend && categories.some((c) => !c.hideInLegend && c.label.trim());
  useScheduleLegendMinHeight(rootRef, showLegend);

  // First-visit tutorial: opened after mount (never during render), once per visitor.
  const { tutorialOpen, closeTutorial } = useScheduleTutorial(tutorial && enableBookmarks, rootRef, setPopupContainer);

  // My schedule controls: the app header's actions slot, else the inline pill.
  const { inHeader, headerHost } = useScheduleHeaderSlot(sectionId, enableBookmarks);
  const mySchedule = mode === "mine";
  // Edit mode (the header's bookmark button): a tap on a card toggles its bookmark.
  const editing = inHeader && mode === "edit";

  const day = days.find((d) => d.id === selectedDayId) ?? days[0];
  // Each dropdown shows only while it has options; a stale choice (the level was deleted) is ignored.
  const levelOptions = schedule.showFilters ? levels.filter((l) => l.label.trim()) : [];
  const categoryOptions = schedule.showFilters ? categories.filter((c) => c.label.trim()) : [];
  const activeLevel = levelOptions.some((l) => l.id === levelFilter) ? levelFilter : "";
  const activeCategory = categoryOptions.some((c) => c.id === categoryFilter) ? categoryFilter : "";
  const filtering = activeLevel !== "" || activeCategory !== "";
  // The day's blocks → rows → cards (stagger, chained blocks, offsets, end gaps, labels,
  // track headers, colours): the plan shared with the admin's poster.
  const dayId = day?.id;
  const plan = useMemo(
    () => (dayId === undefined
      ? undefined
      : planScheduleDay(schedule, dayId, {
        ...GRID_PLAN,
        filters: { levelId: activeLevel || undefined, categoryId: activeCategory || undefined },
      })),
    [schedule, dayId, activeLevel, activeCategory],
  );
  const lookups = useScheduleLookups(schedule);

  if (!day || !plan) {
    return <p className="text-muted-foreground">No schedule added yet</p>;
  }

  const { categoryOf, levelOf, teamOf } = lookups;
  const openedSession = schedule.sessions.find((s) => s.id === openSessionId) ?? null;
  const legend = legendCategories(categories);
  const showMySchedule = enableBookmarks && mySchedule;
  const myDaySessions = plan.sessions.filter((s) => bookmarked.has(s.id));
  // Stored ids of sessions since deleted stay in the visitor's storage; never count them.
  const bookmarkCount = schedule.sessions.filter((s) => bookmarked.has(s.id)).length;

  return (
    <div ref={rootRef} data-schedule className="relative flex flex-col">
      {enableBookmarks && (
        // Where the original app had it: top of the schedule, above the day tabs, always visible.
        <div className="mb-4 flex justify-center">
          <Button
            type="button"
            onClick={openShare}
            className="h-auto gap-2 rounded-full px-5 py-2.5 text-sm font-bold"
          >
            {getSocialIcon("instagram")}
            Share my schedule
          </Button>
        </div>
      )}

      {enableBookmarks && !inHeader && (
        <div className="mb-4 flex flex-wrap justify-center gap-2">
          <button
            type="button"
            onClick={toggleMine}
            aria-pressed={mySchedule}
            className={cn(
              PILL,
              mySchedule ? "border-transparent bg-primary text-primary-foreground" : "border-current/25 text-foreground hover:bg-foreground/5",
            )}
          >
            <Bookmark className={cn("h-4 w-4", mySchedule && "fill-current")} aria-hidden />
            My schedule
            {bookmarkCount > 0 && (
              <span className="rounded-full bg-current/15 px-1.5 text-xs tabular-nums">{bookmarkCount}</span>
            )}
          </button>
        </div>
      )}

      {days.length > 1 && (
        <div role="tablist" aria-label="Festival day" className="mb-6 flex flex-wrap justify-center gap-3">
          {days.map((d) => {
            const { big, small } = dayTabParts(d);
            const active = d.id === day.id;
            return (
              <button
                key={d.id}
                type="button"
                role="tab"
                aria-selected={active}
                aria-label={d.label}
                onClick={() => { setSelectedDayId(d.id); }}
                className={cn(
                  "flex min-w-16 flex-col items-center rounded-2xl border px-5 py-2.5 transition-all hover:scale-105 motion-reduce:transition-none",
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
      )}

      <ScheduleFilterBar
        levelOptions={levelOptions}
        categoryOptions={categoryOptions}
        activeLevel={activeLevel}
        activeCategory={activeCategory}
        onLevelChange={setLevelFilter}
        onCategoryChange={setCategoryFilter}
      />

      {showMySchedule ? (
        <ScheduleMyList
          schedule={schedule}
          day={day}
          sessions={myDaySessions}
          filtering={filtering}
          inHeader={inHeader}
          bookmarkCount={bookmarkCount}
          lookups={lookups}
          onOpenSession={openSession}
        />
      ) : (
        <ScheduleDayGrid
          schedule={schedule}
          day={day}
          plan={plan}
          filtering={filtering}
          bookmarked={bookmarked}
          editing={editing}
          lookups={lookups}
          onOpenSession={openSession}
          onToggleBookmark={toggle}
        />
      )}

      {schedule.showLegend && legend.length > 0 && <ScheduleLegend legend={legend} />}

      <SessionDialog
        session={openedSession}
        container={popupContainer}
        schedule={schedule}
        category={openedSession ? categoryOf(openedSession) : undefined}
        level={openedSession ? levelOf(openedSession) : undefined}
        team={openedSession ? teamOf(openedSession) : undefined}
        bookmarked={openedSession ? bookmarked.has(openedSession.id) : false}
        enableBookmarks={enableBookmarks}
        onClose={() => { setOpenSessionId(null); }}
        onToggleBookmark={() => { if (openedSession) toggle(openedSession.id); }}
      />

      {headerHost && createPortal(
        <ScheduleHeaderButtons mode={mode} count={bookmarkCount} onToggleMine={toggleMine} onToggleEdit={toggleEdit} />,
        headerHost,
      )}

      {enableBookmarks && tutorial && (
        <ScheduleTutorial open={tutorialOpen} onClose={closeTutorial} container={popupContainer} inHeader={inHeader} />
      )}

      {enableBookmarks && (
        <ShareScheduleDialog
          open={shareOpen}
          onOpenChange={setShareOpen}
          container={popupContainer}
          schedule={schedule}
          bookmarked={bookmarked}
          sessionColor={(session) => {
            const team = teamOf(session);
            return team ? teamColor(team) : categoryColor(categoryOf(session));
          }}
          eyebrow={shareEyebrow}
          images={schedule.exportLogo ? { ...shareImages, logo: schedule.exportLogo } : shareImages}
        />
      )}
    </div>
  );
}
