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
 * and all ordering rules live in `src/lib/public/schedule.ts`. Export-safe.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Bookmark, ChevronDown, Clock, MapPin, SlidersHorizontal } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { SafeHtml } from "@/components/shared/SafeHtml";
import { useScheduleBookmarks } from "@/hooks/public/use-schedule-bookmarks";
import { useHeaderActionsSlot } from "@/components/public/navigation/header-actions-slot";
import { ScheduleHeaderButtons } from "./ScheduleHeaderButtons";
import { useScheduleMode } from "./use-schedule-mode";
import ShareScheduleDialog from "./ShareScheduleDialog";
import ScheduleTutorial, { SCHEDULE_TUTORIAL_KEY } from "./ScheduleTutorial";
import type { StoryImageSources } from "@/lib/public/schedule-share-image";
import { cn } from "@/lib/utils";
import { getSocialIcon } from "@/components/public/social-icons";
import { teamColor, glow, neonGlowStyle } from "@/lib/public/festival-style";
import {
  ALL_ROOMS,
  columnCount,
  dayTabParts,
  filterSessions,
  blockColumns,
  blockTime,
  groupBlocks,
  groupRows,
  ROW_STAGGER_MAX_MINUTES,
  ROW_END_GAP_MAX_MINUTES,
  roomColumn,
  rowEndGapMinutes,
  rowOffsetMinutes,
  rowRiseMinutes,
  initialDayId,
  sessionArtists,
  sessionPlace,
  sessionTime,
  sessionsForDay,
  type PublicSchedule,
  type PublicScheduleArtist,
  type PublicScheduleCategory,
  type PublicScheduleLevel,
  type PublicScheduleTeam,
  type PublicScheduleSession,
} from "@/lib/public/schedule";

interface ScheduleSectionProps {
  /** Normalized by `toSchedule` at the SectionRenderer boundary. */
  schedule: PublicSchedule;
  /** Scopes the visitor's bookmarks to this schedule. */
  sectionId: string;
  /** Shown above the title on the share image when there is no logo (the app name). */
  shareEyebrow?: string;
  /** Page logo + hero photo for the share image. */
  shareImages?: StoryImageSources;
  /** Show the first-visit "Plan your schedule!" popup (public pages only — never the editor preview). */
  tutorial?: boolean;
  /** The festival's IANA time zone (`app_timezone`): "today" is its date there; unset → the visitor's date. */
  timeZone?: string;
}

/** Set when the dismissal could not be stored (private mode): don't nag again this session. */
let tutorialDismissedInSession = false;

function tutorialSeen(): boolean {
  if (tutorialDismissedInSession) return true;
  try {
    return localStorage.getItem(SCHEDULE_TUTORIAL_KEY) !== null;
  } catch {
    return true;
  }
}

const HEADING_FONT = { fontFamily: "var(--font-heading)" } as const;
const READABLE_SHADOW = "0 1px 3px rgb(0 0 0 / 0.55)";
/** The inline "My schedule" pill (body font, like the day tabs). */
const PILL = "flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-semibold transition-colors";
const GLOW_SHADOW = "0 0 24px color-mix(in srgb, var(--glow-color) 35%, transparent)";
const FALLBACK_CATEGORY_COLOR = "var(--primary)";

/**
 * Vertical misalignment per minute: a card that starts after its row sits that
 * much lower (10:15 beside 10:00 → 30px; the stagger limit keeps it at ≤ 60px)
 * and a card that ends before the row's latest end stops that much higher.
 */
const STAGGER_PX_PER_MINUTE = 2;
/** The gap above a lowered card holds its start time, so it is never thinner than that label. */
const START_LABEL_PX = 20;

function gridColumns(count: number) {
  return { gridTemplateColumns: `repeat(${String(count)}, minmax(0, 1fr))` };
}

function categoryColor(category: PublicScheduleCategory | undefined): string {
  return category?.color ?? FALLBACK_CATEGORY_COLOR;
}

/** Uncoloured tag background: translucent ink on category cards; on team cards (artwork
 *  behind, card ink) a near-solid card colour so the text stays readable over the image. */
const PLAIN_TAG = "bg-current/15";
const PLAIN_TAG_ON_TEAM = "bg-card/85";

/**
 * The level badge (original app: a pill in the level colour with white text).
 * A level without a colour gets a translucent pill in the surrounding ink so it
 * stays readable on both category (white ink) and team (card ink) cards.
 */
function LevelBadge({ level, className, plainClassName = PLAIN_TAG }: { level: PublicScheduleLevel; className?: string; plainClassName?: string }) {
  return (
    <span
      data-session-level={level.id}
      className={cn(
        "inline-flex max-w-full items-center truncate rounded-full px-2 py-0.5 font-semibold leading-none",
        level.color ? "text-white" : plainClassName,
        className,
      )}
      style={level.color ? { backgroundColor: level.color, textShadow: READABLE_SHADOW } : undefined}
    >
      {level.label}
    </span>
  );
}

interface FilterSelectProps {
  /** Accessible name of the trigger and list ("Level"); `allLabel` is the "All …" option. */
  label: string;
  allLabel: string;
  value: string;
  options: readonly { id: string; label: string; color?: string }[];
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


/**
 * One artist's photo cropped to the upper half of the body: the image is drawn
 * at twice the slot's height (natural width), top-aligned and centred, and the
 * slot clips the rest — always exactly the top half, whatever the photo's
 * proportions. In a narrow slot (several artists) the sides are cropped rather
 * than the person shrunk. The artist's "Photo size" (`scale`) multiplies that
 * height, so a photo framed with lots of air can be enlarged (or a tight one
 * shrunk) to sit at the same size as the others.
 */
function HalfBodyPhoto({ artist }: { artist: PublicScheduleArtist }) {
  return (
    <div data-artist-photo={artist.id} className="relative h-full min-w-0 flex-1 overflow-hidden">
      <img
        src={artist.photo}
        alt={artist.name}
        loading="lazy"
        className="absolute left-1/2 top-0 w-auto max-w-none -translate-x-1/2"
        style={{ height: `${String(200 * artist.scale)}%` }}
      />
    </div>
  );
}

/**
 * Popup photo heights: the artists' relative sizes, normalised so the largest
 * fills the band (nothing overflows or gets its head clipped).
 */
function popupPhotoHeight(artist: PublicScheduleArtist, photos: readonly PublicScheduleArtist[]): string {
  const max = Math.max(...photos.map((p) => p.scale));
  return `${String(Math.round((artist.scale / max) * 1000) / 10)}%`;
}

interface SessionCardProps {
  session: PublicScheduleSession;
  /** Artist photos for this session (sessionArtists). */
  photos: PublicScheduleArtist[];
  category: PublicScheduleCategory | undefined;
  level: PublicScheduleLevel | undefined;
  team: PublicScheduleTeam | undefined;
  /** Halo in the team colour (schedule's team glow setting). */
  teamGlow: boolean;
  compact: boolean;
  showTime: boolean;
  /** Room name shown on the card (rows size to their cards, so there is no room header). */
  room?: string;
  bookmarked: boolean;
  /** Header edit mode: a tap toggles the bookmark; unbookmarked cards are dimmed. */
  editing?: boolean;
  onOpen: () => void;
}

/** The bookmarked ring (original app: ring-2 ring-primary ring-offset-2), as a box-shadow so it composes with the team glow. */
const BOOKMARK_RING = "0 0 0 2px var(--background), 0 0 0 4px var(--primary)";

function SessionCard({ session, photos, category, level, team, teamGlow, compact, showTime, room, bookmarked, editing = false, onOpen }: SessionCardProps) {
  const time = sessionTime(session);
  const heading = session.artists || session.title;
  const subtitle = session.artists ? session.title : "";
  const isWide = session.roomId === ALL_ROOMS;
  // Category cards sit on a saturated category colour → white text. Team cards sit
  // on the theme's card colour (light on light themes) → the card's own text colour.
  const ink = team ? "text-card-foreground" : "text-white";
  const label = [session.title, session.artists && `with ${session.artists}`, time].filter(Boolean).join(", ");
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`${editing ? "Bookmark " : ""}${label}`}
      aria-pressed={editing ? bookmarked : undefined}
      data-schedule-session={session.id}
      data-team={team?.id}
      className={cn(
        "pointer-events-auto relative flex h-full w-full cursor-pointer flex-col overflow-hidden rounded-xl p-2.5 text-left shadow-card transition-all hover:scale-[1.03] focus-visible:outline-2 focus-visible:outline-offset-2 motion-reduce:transition-none motion-reduce:hover:scale-100",
        team ? "border-2 bg-card" : "border border-white/10",
        editing && !bookmarked && "opacity-40",
      )}
      style={{
        ...(team
          ? { borderColor: teamColor(team) }
          : { backgroundColor: categoryColor(category) }),
        boxShadow: [bookmarked && BOOKMARK_RING, team && teamGlow && glow(teamColor(team), 16, 33)].filter(Boolean).join(", ") || undefined,
      }}
    >
      {team?.background && (
        <div
          className="pointer-events-none absolute inset-0 bg-cover bg-center opacity-35"
          style={{ backgroundImage: `url(${team.background})` }}
          aria-hidden
        />
      )}
      {bookmarked && (
        <Bookmark className={cn("absolute right-1.5 top-1.5 z-10 h-4 w-4 fill-current", ink)} aria-hidden />
      )}
      <div className={cn("relative z-10", compact ? "min-h-[3.75rem]" : "min-h-[4rem]")}>
        {room && (
          <p
            data-session-room
            className={cn("mb-0.5 pr-4 font-semibold uppercase tracking-wider opacity-70", ink, compact ? "text-[9px]" : "text-[10px]")}
          >
            {room}
          </p>
        )}
        <h3
          className={cn(
            "line-clamp-2 pr-4 font-bold uppercase leading-tight tracking-wide",
            ink,
            compact ? "text-[11px]" : "text-sm",
          )}
          style={{ ...HEADING_FONT, textShadow: team ? undefined : READABLE_SHADOW }}
        >
          {heading}
        </h3>
        {subtitle && (
          <p className={cn("mt-0.5 line-clamp-3 leading-tight opacity-90", ink, compact ? "text-[11px]" : "text-sm")}>
            {subtitle}
          </p>
        )}
        {showTime && !isWide && time && <p className={cn("mt-0.5 text-[11px] opacity-70", ink)}>{time}</p>}
        {/* Tag row (original app: level pill + type): the level in its colour, the
            category/type as a translucent pill in the card ink. */}
        {(level || category?.label.trim()) && (
          <p className={cn("mt-1 flex flex-wrap gap-1", ink, compact ? "text-[9px]" : "text-[10px]")}>
            {level && <LevelBadge level={level} plainClassName={team ? PLAIN_TAG_ON_TEAM : PLAIN_TAG} />}
            {category?.label.trim() && (
              <span
                data-session-category={category.id}
                className={cn(
                  "inline-flex max-w-full items-center truncate rounded-full px-2 py-0.5 font-semibold leading-none",
                  team ? PLAIN_TAG_ON_TEAM : PLAIN_TAG,
                )}
              >
                {category.label}
              </span>
            )}
          </p>
        )}
      </div>
      {/* Image area, always reserved so cards in a row line up: artist photos
          (half body), else the team emblem. */}
      <div className={cn("relative z-10 mt-auto flex items-end justify-center gap-0.5", compact ? "h-20" : "h-24")}>
        {photos.length > 0
          ? photos.map((artist) => <HalfBodyPhoto key={artist.id} artist={artist} />)
          : team?.emblem && (
            <img src={team.emblem} alt={`${team.fullName} emblem`} className="max-h-full w-auto object-contain" loading="lazy" />
          )}
      </div>
    </button>
  );
}

interface SessionDialogProps {
  session: PublicScheduleSession | null;
  /** The page's themed root, so the popup inherits theme variables and fonts. */
  container: HTMLElement | undefined;
  schedule: PublicSchedule;
  category: PublicScheduleCategory | undefined;
  level: PublicScheduleLevel | undefined;
  team: PublicScheduleTeam | undefined;
  bookmarked: boolean;
  enableBookmarks: boolean;
  onClose: () => void;
  onToggleBookmark: () => void;
}

function SessionDialog({
  session,
  container,
  schedule,
  category,
  level,
  team,
  bookmarked,
  enableBookmarks,
  onClose,
  onToggleBookmark,
}: SessionDialogProps) {
  if (!session) return null;
  const photos = sessionArtists(session, schedule);
  const eyebrow = [team ? team.fullName : category?.label, session.track].filter(Boolean).join(" · ");
  const time = sessionTime(session);
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        container={container}
        overlayClassName="bg-black/80 supports-backdrop-filter:backdrop-blur-none"
        className="w-[calc(100%-2rem)] max-w-md gap-0 overflow-hidden rounded-2xl border border-white/10 bg-card p-0 text-foreground sm:max-w-md"
      >
        <div
          className="relative bg-cover bg-center px-6 pb-4 pt-8"
          style={
            team
              ? { backgroundImage: team.background ? `url(${team.background})` : undefined }
              : { backgroundColor: categoryColor(category) }
          }
        >
          {team && <div className="absolute inset-0 bg-black/45" aria-hidden />}
          <div className="relative z-10 flex h-56 items-end justify-center gap-1">
            {photos.length > 0 ? photos.map((artist) => (
              <img
                key={artist.id}
                src={artist.photo}
                alt={artist.name}
                data-artist-photo={artist.id}
                className="max-h-full min-w-0 flex-1 object-contain object-bottom"
                style={{ height: popupPhotoHeight(artist, photos) }}
              />
            )) : team?.emblem && (
              <img
                src={team.emblem}
                alt={`${team.fullName} emblem`}
                className={cn("max-h-full w-auto object-contain", schedule.teamGlow && "animate-neon-pulse")}
                style={schedule.teamGlow ? neonGlowStyle(teamColor(team)) : undefined}
              />
            )}
          </div>
        </div>
        <div className="space-y-4 px-6 pb-6 pt-4">
          <div>
            {eyebrow && (
              <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">{eyebrow}</p>
            )}
            <DialogTitle className="mt-1 text-xl font-bold uppercase leading-tight" style={HEADING_FONT}>
              {session.title}
            </DialogTitle>
            {session.artists && <p className="mt-1 text-lg font-semibold text-accent">{session.artists}</p>}
          </div>

          <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground">
            {time && (
              <span className="flex items-center gap-1.5">
                <Clock className="h-4 w-4" aria-hidden />
                {time}
              </span>
            )}
            <span className="flex items-center gap-1.5">
              <MapPin className="h-4 w-4" aria-hidden />
              {sessionPlace(session, schedule)}
            </span>
            {level && (
              <span className="flex items-center text-foreground">
                <LevelBadge level={level} className="text-[11px]" />
              </span>
            )}
          </div>

          <DialogDescription render={<div />} className="text-sm leading-relaxed text-foreground/90">
            {session.description ? (
              <SafeHtml html={session.description} mode="permissive" className="rich-text [&_p]:mb-2" />
            ) : (
              "More details coming soon."
            )}
          </DialogDescription>

          {enableBookmarks && (
            <Button
              onClick={onToggleBookmark}
              variant={bookmarked ? "secondary" : "default"}
              className="h-auto w-full rounded-full py-4 font-bold uppercase tracking-wide"
            >
              <Bookmark className={cn("mr-2 h-5 w-5", bookmarked && "fill-current")} aria-hidden />
              {bookmarked ? "Remove from my schedule" : "Add to my schedule"}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Empty state when the level/category filters leave nothing (original app wording). */
function NoMatch() {
  return (
    <div data-schedule-empty className="py-10 text-center text-muted-foreground">
      <SlidersHorizontal className="mx-auto mb-4 h-12 w-12" aria-hidden />
      <p className="font-medium">No sessions match your filters</p>
      <p className="mt-2 text-sm">Try another level or category</p>
    </div>
  );
}

export default function ScheduleSection({ schedule, sectionId, shareEyebrow = "", shareImages, tutorial = false, timeZone }: ScheduleSectionProps) {
  const { days, rooms, categories, levels, enableBookmarks } = schedule;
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
  // Which filter dropdown is open (one at a time, like the original app).
  const [openFilter, setOpenFilter] = useState<"level" | "category" | null>(null);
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

  // Legend always at the bottom of the screen: the root is at least as tall as
  // the viewport below its top edge, so with few cards (or a filter leaving
  // none) the legend is pushed to the bottom; on long days `sticky` pins it.
  // Measured in the root's own window (the editor preview is an iframe).
  const showLegend = schedule.showLegend && categories.some((c) => !c.hideInLegend && c.label.trim());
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
  }, [showLegend]);

  // First-visit tutorial: opened after mount (never during render), once per visitor.
  const [tutorialOpen, setTutorialOpen] = useState(false);
  useEffect(() => {
    if (!tutorial || !enableBookmarks || tutorialSeen()) return;
    setPopupContainer(rootRef.current?.closest<HTMLElement>("[data-theme-root]") ?? undefined);
    setTutorialOpen(true);
  }, [tutorial, enableBookmarks]);
  const closeTutorial = () => {
    setTutorialOpen(false);
    try {
      localStorage.setItem(SCHEDULE_TUTORIAL_KEY, "1");
    } catch {
      tutorialDismissedInSession = true;
    }
  };

  // My schedule controls: with an app header the section claims its generic actions
  // slot and portals the eye (my schedule) + bookmark (edit mode) buttons into it
  // (post-mount: the slot element only exists once the header has mounted);
  // otherwise — site header, or another schedule section already owns the slot —
  // it draws the inline "My schedule" pill. This section owns all the state.
  const slot = useHeaderActionsSlot();
  const slotClaim = slot?.claim;
  const slotRelease = slot?.release;
  const slotAvailable = slot?.available === true && enableBookmarks;
  useEffect(() => {
    if (!slotAvailable) return;
    slotClaim?.(sectionId);
    return () => { slotRelease?.(sectionId); };
  }, [slotAvailable, slotClaim, slotRelease, sectionId]);
  // Until the claim resolves (first render, prerender) the slot counts as ours so
  // the inline pill never flashes in on app-header pages.
  const inHeader = slotAvailable && (slot.owner === null || slot.owner === sectionId);
  const headerHost = inHeader && slot.owner === sectionId ? slot.element : null;
  const mySchedule = mode === "mine";
  // Edit mode (the header's bookmark button): a tap on a card toggles its bookmark.
  const editing = inHeader && mode === "edit";

  const day = days.find((d) => d.id === selectedDayId) ?? days[0];
  const allDaySessions = useMemo(
    () => (day ? sessionsForDay(schedule.sessions, day.id) : []),
    [schedule.sessions, day],
  );
  // Each dropdown shows only while it has options; a stale choice (the level was deleted) is ignored.
  const levelOptions = schedule.showFilters ? levels.filter((l) => l.label.trim()) : [];
  const categoryOptions = schedule.showFilters ? categories.filter((c) => c.label.trim()) : [];
  const activeLevel = levelOptions.some((l) => l.id === levelFilter) ? levelFilter : "";
  const activeCategory = categoryOptions.some((c) => c.id === categoryFilter) ? categoryFilter : "";
  const filtering = activeLevel !== "" || activeCategory !== "";
  const daySessions = useMemo(
    () => filterSessions(allDaySessions, { levelId: activeLevel || undefined, categoryId: activeCategory || undefined }),
    [allDaySessions, activeLevel, activeCategory],
  );
  // Sessions starting within 30 min of a running row share it (parallel workshops), their cards offset by the gap.
  const rows = useMemo(
    () => groupRows(daySessions, rooms, { staggerMinutes: ROW_STAGGER_MAX_MINUTES }),
    [daySessions, rooms],
  );
  // Overlapping staggered rows chain into a block that reads as one continuous timeline under one time span.
  const blocks = useMemo(() => groupBlocks(rows), [rows]);
  const categoryById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const levelById = useMemo(() => new Map(levels.map((l) => [l.id, l])), [levels]);
  const teamById = useMemo(() => new Map(schedule.teams.map((f) => [f.id, f])), [schedule.teams]);

  if (!day) {
    return <p className="text-muted-foreground">No schedule added yet</p>;
  }

  const roomCount = columnCount(daySessions, rooms);
  const openedSession = schedule.sessions.find((s) => s.id === openSessionId) ?? null;
  const legend = categories.filter((c) => !c.hideInLegend && c.label.trim());
  const showMySchedule = enableBookmarks && mySchedule;
  const myDaySessions = daySessions.filter((s) => bookmarked.has(s.id));
  // Stored ids of sessions since deleted stay in the visitor's storage; never count them.
  const bookmarkCount = schedule.sessions.filter((s) => bookmarked.has(s.id)).length;
  const categoryOf = (session: PublicScheduleSession) =>
    session.categoryId ? categoryById.get(session.categoryId) : undefined;
  const levelOf = (session: PublicScheduleSession) =>
    session.levelId ? levelById.get(session.levelId) : undefined;
  const teamOf = (session: PublicScheduleSession) =>
    session.teamId ? teamById.get(session.teamId) : undefined;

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

      {(levelOptions.length > 0 || categoryOptions.length > 0) && (
        <div data-schedule-filters className="mx-auto mb-4 flex w-full max-w-md gap-2">
          {levelOptions.length > 0 && (
            <FilterSelect
              label="Level"
              allLabel="All levels"
              value={activeLevel}
              options={levelOptions}
              open={openFilter === "level"}
              onOpenChange={(o) => { setOpenFilter(o ? "level" : null); }}
              onChange={setLevelFilter}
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
              onChange={setCategoryFilter}
            />
          )}
        </div>
      )}

      {showMySchedule ? (
        <div className="mx-auto w-full max-w-md space-y-3">
          <h2
            className="text-center text-sm uppercase tracking-widest text-muted-foreground"
            style={HEADING_FONT}
          >
            My {day.label}
          </h2>
          {myDaySessions.length === 0 ? (
            filtering ? (
              <NoMatch />
            ) : inHeader ? (
              <div data-schedule-empty className="py-10 text-center text-muted-foreground">
                <Bookmark className="mx-auto mb-4 h-12 w-12" aria-hidden />
                <p className="font-medium">
                  No bookmarked sessions{bookmarkCount > 0 ? ` on ${day.label}` : ""}
                </p>
                <p className="mt-2 text-sm">
                  Tap <Bookmark className="inline h-4 w-4" aria-hidden /> in the header to start bookmarking
                </p>
              </div>
            ) : (
              <p className="rounded-2xl bg-muted p-6 text-center text-sm text-muted-foreground">
                No bookmarks for {day.label} yet. Tap any session and choose “Add to my schedule”.
              </p>
            )
          ) : (
            myDaySessions.map((session) => (
              <div key={session.id}>
                <p className="mb-1 text-sm font-semibold text-muted-foreground">
                  {[sessionTime(session), sessionPlace(session, schedule)].filter(Boolean).join(" · ")}
                </p>
                <SessionCard
                  session={session}
                  photos={sessionArtists(session, schedule)}
                  category={categoryOf(session)}
                  level={levelOf(session)}
                  team={teamOf(session)}
                  teamGlow={schedule.teamGlow}
                  compact={false}
                  showTime={false}
                  bookmarked
                  onOpen={() => { openSession(session.id); }}
                />
              </div>
            ))
          )}
        </div>
      ) : (
        <>
          {daySessions.length === 0 && (
            filtering ? (
              <NoMatch />
            ) : (
              <p className="rounded-2xl bg-muted p-6 text-center text-sm text-muted-foreground">
                No sessions on {day.label} yet.
              </p>
            )
          )}

          <div className="space-y-4">
            {blocks.map((block, b) => {
              const columns = blockColumns(block, rooms);
              const cols = columns.length;
              const startsTrackBlock =
                block.some((row) => row.items.some((s) => s.track)) && !blocks[b - 1]?.some((row) => row.items.some((s) => s.track));
              const first = block[0];
              const key = `${first?.start ?? ""}-${first?.items[0]?.id ?? String(b)}`;
              return (
                <section key={key} data-schedule-block={block.length}>
                  {startsTrackBlock && (
                    <div className="mb-2 mt-2 grid gap-2" style={gridColumns(cols)}>
                      {columns.map((col) => {
                        const s = block.flatMap((row) => row.items).find((item) => roomColumn(item, rooms) === col && item.track);
                        return s ? (
                          <h3
                            key={col}
                            style={HEADING_FONT}
                            className="flex items-center justify-center rounded-lg border border-accent/40 bg-accent/10 px-1 py-1.5 text-center text-[10px] font-bold uppercase tracking-wider text-accent"
                          >
                            {s.track}
                          </h3>
                        ) : <span key={col} aria-hidden />;
                      })}
                    </div>
                  )}
                  {/* One time on top of the block: a lone synchronized row's time, else the block's span. */}
                  <p className="mb-1 text-sm font-semibold text-muted-foreground">{blockTime(block)}</p>
                  {block.map((row, r) => {
                    // Misaligned rows: a later start pushes the card down by its gap, an earlier
                    // end pulls its bottom up; such rows (and every row of a chained block) print
                    // each card's own time. A chained row rises into the one above by their time
                    // overlap, so in every room the two cards sit exactly their break apart; every
                    // card of a chained row carries the small start label, so the whole row is
                    // shifted down by the label's height (holes stay proportional).
                    const prev = block[r - 1];
                    const rise = prev ? rowRiseMinutes(prev, row, rooms) : 0;
                    const chainedRow = r > 0;
                    const offsets = row.items.map((s) => rowOffsetMinutes(row, s));
                    const endGaps = row.items.map((s) => Math.min(ROW_END_GAP_MAX_MINUTES, rowEndGapMinutes(row, s)));
                    const misaligned = block.length > 1 || offsets.some((m) => m > 0) || endGaps.some((m) => m > 0);
                    return (
                      <div
                        key={`${row.start}-${row.items[0]?.id ?? String(r)}`}
                        className="grid gap-2"
                        style={{ ...gridColumns(cols), marginTop: rise > 0 ? `${String(-rise * STAGGER_PX_PER_MINUTE)}px` : undefined }}
                        data-schedule-row-cols={cols}
                        data-schedule-row-rise-min={rise > 0 ? rise : undefined}
                      >
                        {columns.map((col) => {
                          const idx = row.items.findIndex((s) => roomColumn(s, rooms) === col);
                          const session = row.items[idx];
                          if (!session) return <div key={col} aria-hidden />;
                          const spansAll = session.roomId === ALL_ROOMS;
                          const offset = offsets[idx] ?? 0;
                          const endGap = endGaps[idx] ?? 0;
                          // The small start time goes on every card but the one(s) at the block's start.
                          const labelled = Boolean(session.start) && session.start !== first?.start;
                          const paddingTop = chainedRow
                            ? START_LABEL_PX + offset * STAGGER_PX_PER_MINUTE
                            : offset > 0 ? Math.max(START_LABEL_PX, offset * STAGGER_PX_PER_MINUTE) : 0;
                          return (
                            <div
                              key={session.id}
                              // The paddings are transparent holes in the timeline; clicks fall through to whatever is under them.
                              className="pointer-events-none relative"
                              data-schedule-offset-min={offset > 0 ? offset : undefined}
                              data-schedule-end-gap-min={endGap > 0 ? endGap : undefined}
                              style={{
                                paddingTop: paddingTop > 0 ? `${String(paddingTop)}px` : undefined,
                                paddingBottom: endGap > 0 ? `${String(endGap * STAGGER_PX_PER_MINUTE)}px` : undefined,
                              }}
                            >
                              {labelled && (
                                // The card's start time, just above it (the block's time is the first start).
                                <p
                                  data-schedule-start-label
                                  className="absolute left-1 text-xs font-semibold leading-5 text-muted-foreground"
                                  style={{ top: `${String(paddingTop - START_LABEL_PX)}px` }}
                                >
                                  {session.start}
                                </p>
                              )}
                              <SessionCard
                                session={session}
                                photos={sessionArtists(session, schedule)}
                                category={categoryOf(session)}
                                level={levelOf(session)}
                                team={teamOf(session)}
                                teamGlow={schedule.teamGlow}
                                compact={cols >= 3}
                                showTime={(cols < 3 || misaligned) && !spansAll}
                                room={roomCount > 1 && !spansAll ? sessionPlace(session, schedule) : undefined}
                                bookmarked={enableBookmarks && bookmarked.has(session.id)}
                                editing={editing}
                                onOpen={() => { if (editing) toggle(session.id); else openSession(session.id); }}
                              />
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </section>
              );
            })}
          </div>
        </>
      )}

      {schedule.showLegend && legend.length > 0 && <div className="h-6 shrink-0" aria-hidden />}
      {schedule.showLegend && legend.length > 0 && (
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
      )}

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
