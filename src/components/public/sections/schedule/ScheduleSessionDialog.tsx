/**
 * @file ScheduleSessionDialog.tsx
 * @description The Schedule section's session popup: the artists' whole photos (or
 * the team emblem) over the category/team backdrop, eyebrow, title, artists, time,
 * place, level badge, rich-text description and the add/remove "my schedule"
 * button. Portalled into the page's themed root so it inherits theme variables.
 * Renders nothing without a session. Export-safe.
 */
import { Bookmark, Clock, MapPin } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { APP_Z } from "@/components/public/app-layers";
import { Button } from "@/components/ui/button";
import { SafeHtml } from "@/components/shared/SafeHtml";
import { cn } from "@/lib/utils";
import { teamColor, neonGlowStyle } from "@/lib/public/festival-style";
import {
  sessionArtists,
  sessionPlace,
  sessionTime,
  type PublicSchedule,
  type PublicScheduleArtist,
  type PublicScheduleCategory,
  type PublicScheduleLevel,
  type PublicScheduleTeam,
  type PublicScheduleSession,
} from "@/lib/public/schedule";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { t, tf } from "@/lib/public/ui-strings";
import { scheduleImage } from "@/lib/public/schedule-images";
import { HEADING_FONT, categoryColor } from "./schedule-style";
import { LevelBadge } from "./ScheduleSessionCard";

/**
 * Popup photo heights: the artists' relative sizes, normalised so the largest
 * fills the band (nothing overflows or gets its head clipped).
 */
function popupPhotoHeight(artist: PublicScheduleArtist, photos: readonly PublicScheduleArtist[]): string {
  const max = Math.max(...photos.map((p) => p.scale));
  return `${String(Math.round((artist.scale / max) * 1000) / 10)}%`;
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

export function SessionDialog({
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
  const lang = usePublicLanguageCode();
  if (!session) return null;
  const photos = sessionArtists(session, schedule);
  const eyebrow = [team ? team.fullName : category?.label, session.track].filter(Boolean).join(" · ");
  const time = sessionTime(session);
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        container={container}
        layerClassName={APP_Z.dialog}
        overlayClassName="bg-black/80 supports-backdrop-filter:backdrop-blur-none"
        className="w-[calc(100%-2rem)] max-w-md gap-0 overflow-hidden rounded-2xl border border-white/10 bg-card p-0 text-foreground sm:max-w-md"
      >
        <div
          className="relative px-6 pb-4 pt-8"
          style={team || session.background ? undefined : { backgroundColor: categoryColor(category) }}
        >
          {session.background ? (
            <img
              {...scheduleImage(session.background, "teamBackground")}
              alt=""
              className="absolute inset-0 h-full w-full object-cover object-center"
              aria-hidden
            />
          ) : team?.background ? (
            <img
              {...scheduleImage(team.background, "teamBackground")}
              alt=""
              className="absolute inset-0 h-full w-full object-cover object-center"
              aria-hidden
            />
          ) : null}
          {/* A session's own artwork reads as a hero (nothing sits over it but a bottom
              photo/emblem) → a soft bottom-weighted scrim; a team header keeps its flat dim. */}
          {session.background ? (
            <div className="absolute inset-0 bg-gradient-to-t from-black/55 to-black/15" aria-hidden />
          ) : team ? (
            <div className="absolute inset-0 bg-black/45" aria-hidden />
          ) : null}
          <div className="relative z-10 flex h-56 items-end justify-center gap-1">
            {photos.length > 0 ? photos.map((artist) => (
              <img
                key={artist.id}
                {...scheduleImage(artist.photo, "artistPopup")}
                alt={artist.name}
                data-artist-photo={artist.id}
                className="max-h-full min-w-0 flex-1 object-contain object-bottom"
                style={{ height: popupPhotoHeight(artist, photos) }}
              />
            )) : team?.emblem && (
              <img
                {...scheduleImage(team.emblem, "emblem")}
                alt={tf("scheduleEmblem", lang, { team: team.fullName })}
                className="max-h-full w-auto object-contain animate-neon-pulse"
                style={neonGlowStyle(teamColor(team))}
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
            {(session.artists || session.subtitle) && (
              <p className="mt-1 text-lg font-semibold text-accent">{session.artists || session.subtitle}</p>
            )}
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
              t("scheduleMoreDetails", lang)
            )}
          </DialogDescription>

          {enableBookmarks && (
            <Button
              onClick={onToggleBookmark}
              // Bookmarked = an outline in the dialog's own text colour, never a fill: the
              // theme's secondary colour can be as pale as the card while its button ink is
              // white (unreadable), and app toggles never show "on" as a primary fill.
              variant={bookmarked ? "ghost" : "default"}
              data-bookmarked={bookmarked || undefined}
              className={cn(
                "h-auto w-full rounded-full py-4 text-base font-bold uppercase tracking-wide",
                bookmarked && "border-2 border-current bg-transparent text-foreground hover:bg-foreground/10 hover:text-foreground",
              )}
            >
              <Bookmark className={cn("mr-2 h-5 w-5", bookmarked && "fill-current")} aria-hidden />
              {t(bookmarked ? "scheduleRemove" : "scheduleAdd", lang)}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
