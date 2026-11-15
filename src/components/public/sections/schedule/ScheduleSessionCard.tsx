/**
 * @file ScheduleSessionCard.tsx
 * @description One session card of the Schedule section (a button that opens the
 * session popup, or toggles the bookmark in header edit mode): heading, artists,
 * time, level badge + category tag, bookmark ring/icon, and the always-reserved
 * image area with the artists' half-body photos (else the team emblem). Also
 * exports `LevelBadge`, shared with the popup. Category cards sit on the category
 * colour (white ink); team cards on the theme card colour with the team's border,
 * artwork and glow (always on). Export-safe.
 */
import { Bookmark } from "lucide-react";
import { cn } from "@/lib/utils";
import { teamColor, glow } from "@/lib/public/festival-style";
import {
  ALL_ROOMS,
  sessionTime,
  type PublicScheduleArtist,
  type PublicScheduleCategory,
  type PublicScheduleLevel,
  type PublicScheduleTeam,
  type PublicScheduleSession,
} from "@/lib/public/schedule";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { t, tf } from "@/lib/public/ui-strings";
import { scheduleImage } from "@/lib/public/schedule-images";
import { HEADING_FONT, READABLE_SHADOW } from "./schedule-style";

/** Uncoloured tag background: translucent ink on category cards; on team cards (artwork
 *  behind, card ink) a near-solid card colour so the text stays readable over the image. */
const PLAIN_TAG = "bg-current/15";
const PLAIN_TAG_ON_TEAM = "bg-card/85";

/**
 * The level badge (original app: a pill in the level colour with white text).
 * A level without a colour gets a translucent pill in the surrounding ink so it
 * stays readable on both category (white ink) and team (card ink) cards.
 */
export function LevelBadge({ level, className, plainClassName = PLAIN_TAG }: { level: PublicScheduleLevel; className?: string; plainClassName?: string }) {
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
    <span data-artist-photo={artist.id} className="relative block h-full min-w-0 flex-1 overflow-hidden">
      <img
        {...scheduleImage(artist.photo, "artistCard")}
        alt={artist.name}
        loading="lazy"
        className="absolute left-1/2 top-0 w-auto max-w-none -translate-x-1/2"
        style={{ height: `${String(200 * artist.scale)}%` }}
      />
    </span>
  );
}

interface SessionCardProps {
  session: PublicScheduleSession;
  /** Artist photos for this session (sessionArtists). */
  photos: PublicScheduleArtist[];
  /** Card colour without a team: the category's, else the grid's fallback. */
  colour: string;
  category: PublicScheduleCategory | undefined;
  level: PublicScheduleLevel | undefined;
  team: PublicScheduleTeam | undefined;
  compact: boolean;
  showTime: boolean;
  /** Room name shown on the card (rows size to their cards, so there is no room header). */
  room?: string;
  bookmarked: boolean;
  /** Header edit mode: a tap toggles the bookmark; unbookmarked cards are dimmed. */
  editing?: boolean;
  onOpen: () => void;
}

/** The bookmarked ring (original app: ring-2 ring-primary ring-offset-2), as a box-shadow so it composes with the team halo. */
const BOOKMARK_RING = "0 0 0 2px var(--background), 0 0 0 4px var(--primary)";

export function SessionCard({ session, photos, colour, category, level, team, compact, showTime, room, bookmarked, editing = false, onOpen }: SessionCardProps) {
  const lang = usePublicLanguageCode();
  const time = sessionTime(session);
  const heading = session.artists || session.title;
  // Without artists the title is the heading, over the session's own subtitle (if any).
  const subtitle = session.artists ? session.title : session.subtitle;
  const isWide = session.roomId === ALL_ROOMS;
  // A session's own background image sits behind the whole card.
  const hasBg = Boolean(session.background);
  // Category cards sit on a saturated category colour → white text. Team cards sit
  // on the theme's card colour (light on light themes) → the card's own text colour.
  // A session background image overrides both: white ink with a shadow for readability.
  const ink = team && !hasBg ? "text-card-foreground" : "text-white";
  // Tag pills: over a session image a dark semi-solid pill keeps them readable.
  const plainTag = hasBg ? "bg-black/45" : team ? PLAIN_TAG_ON_TEAM : PLAIN_TAG;
  // The accessible name carries everything the card shows: title, artists, time, room, team
  // (otherwise only its colours and emblem, whose alt the name hides), level, category.
  const label = [
    session.title,
    session.subtitle,
    session.artists && tf("scheduleCardWith", lang, { artists: session.artists }),
    time,
    room,
    team?.fullName.trim(),
    level?.label.trim(),
    category?.label.trim(),
    // The bookmark icon is decorative; outside edit mode (where aria-pressed carries it) the name says it.
    bookmarked && !editing && t("scheduleCardInMine", lang),
  ].filter(Boolean).join(", ");
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={editing ? tf("scheduleCardBookmark", lang, { label }) : label}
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
          : { backgroundColor: colour }),
        boxShadow: [bookmarked && BOOKMARK_RING, team && glow(teamColor(team), 16, 33)].filter(Boolean).join(", ") || undefined,
      }}
    >
      {session.background ? (
        <>
          <img
            {...scheduleImage(session.background, "teamBackgroundSmall")}
            alt=""
            className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center"
            loading="lazy"
            aria-hidden
          />
          {/* Scrim so the white heading/subtitle stay readable over any artwork. */}
          <span className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/35 to-black/45" aria-hidden />
        </>
      ) : team?.background ? (
        <img
          {...scheduleImage(team.background, "teamBackgroundSmall")}
          alt=""
          className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-35"
          loading="lazy"
          aria-hidden
        />
      ) : null}
      {bookmarked && (
        <Bookmark className={cn("absolute right-1.5 top-1.5 z-10 h-4 w-4 fill-current", ink)} aria-hidden />
      )}
      {/* Only phrasing content inside a <button>: spans styled as blocks (the button's accessible name is the label above). */}
      <span className={cn("relative z-10 block", compact ? "min-h-[3.75rem]" : "min-h-[4rem]")}>
        {room && (
          <span
            data-session-room
            className={cn("mb-0.5 block pr-4 font-semibold uppercase tracking-wider opacity-70", ink, compact ? "text-[9px]" : "text-[10px]")}
          >
            {room}
          </span>
        )}
        <span
          className={cn(
            "line-clamp-2 block pr-4 font-bold uppercase leading-tight tracking-wide",
            ink,
            compact ? "text-[11px]" : "text-sm",
          )}
          style={{ ...HEADING_FONT, textShadow: team && !hasBg ? undefined : READABLE_SHADOW }}
        >
          {heading}
        </span>
        {subtitle && (
          <span className={cn("mt-0.5 line-clamp-3 block leading-tight opacity-90", ink, compact ? "text-[11px]" : "text-sm")}>
            {subtitle}
          </span>
        )}
        {showTime && !isWide && time && <span className={cn("mt-0.5 block text-[11px] opacity-70", ink)}>{time}</span>}
        {/* Tag row (original app: level pill + type): the level in its colour, the
            category/type as a translucent pill in the card ink. */}
        {(level || category?.label.trim()) && (
          <span className={cn("mt-1 flex flex-wrap gap-1", ink, compact ? "text-[9px]" : "text-[10px]")}>
            {level && <LevelBadge level={level} plainClassName={plainTag} />}
            {category?.label.trim() && (
              <span
                data-session-category={category.id}
                className={cn(
                  "inline-flex max-w-full items-center truncate rounded-full px-2 py-0.5 font-semibold leading-none",
                  plainTag,
                )}
              >
                {category.label}
              </span>
            )}
          </span>
        )}
      </span>
      {/* Image area, always reserved so cards in a row line up: artist photos
          (half body), else the team emblem. */}
      <span className={cn("relative z-10 mt-auto flex items-end justify-center gap-0.5", compact ? "h-20" : "h-24")}>
        {photos.length > 0
          ? photos.map((artist) => <HalfBodyPhoto key={artist.id} artist={artist} />)
          : team?.emblem && (
            <img {...scheduleImage(team.emblem, "emblem")} alt={tf("scheduleEmblem", lang, { team: team.fullName })} className="max-h-full w-auto object-contain" loading="lazy" />
          )}
      </span>
    </button>
  );
}
