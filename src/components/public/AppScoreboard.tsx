/**
 * @file AppScoreboard.tsx
 * @description App-mode home scoreboard (Admin → App mode → Teams & scores): the
 * top three teams as three equal cards above the AppMenu — 1st in the centre,
 * 2nd on the left, 3rd on the right. Each card shows the team's background
 * artwork (darkened), rank, emblem, name and points. Any further teams follow in a compact row below. Teams and points
 * come from the page's Schedule section (Schedule tab → Teams); in an installed
 * app the points update live from "Publish scores" (use-live-scores). The list stays in
 * rank order in the DOM (screen readers read 1st, 2nd, 3rd); only CSS `order`
 * moves the cards into podium positions. Renders nothing without teams. Reads
 * the theme CSS variables set by PageChrome; each team card has a halo in its
 * colour. The spot under the cards (a logo or a highlighted button) is
 * AppHighlight, placed by PublicLanding. Export-safe.
 */

import { useRef } from "react";
import { glow, teamColor } from "@/lib/public/festival-style";
import { scheduleImage } from "@/lib/public/schedule-images";
import { rankTeams, type PublicSchedule, type PublicScheduleTeam } from "@/lib/public/schedule";
import { useLiveTeams, type LiveScoresPreview } from "@/hooks/public/use-live-scores";
import { cn } from "@/lib/utils";
import { t } from "@/lib/public/ui-strings";
import { usePublicLanguageCode } from "./PublicLanguageContext";

interface AppScoreboardProps {
  schedule: PublicSchedule;
  /**
   * Hide the point numbers (Settings → App layout): every team shows "-" and the
   * order is frozen to the ranking at the moment hiding took effect — see
   * `useFrozenRanking`.
   */
  scoresHidden?: boolean;
  /**
   * While `scoresHidden`: an image shown whole over the middle card (the leader's,
   * Settings → App layout → "Image over hidden points"). That card's "-" stays on
   * top of it. Ignored while the points show.
   */
  hiddenImage?: string;
  /**
   * While `scoresHidden`: the order to keep (team ids, 1st first), saved when "Hide"
   * was chosen in the editor from the live points. Without it the order freezes at the
   * first hidden render (which, in the app, is the published points: the live ones
   * arrive after mount).
   */
  hiddenOrder?: readonly string[];
  className?: string;
  /**
   * Editor preview only: the festival app backend to read live points from, so the
   * preview shows the same scoreboard the installed app does. Absent on the exported
   * app (which polls its own `/api/live-scores`) and on sites without a backend.
   */
  livePreview?: LiveScoresPreview | null;
}

/**
 * The hidden-points image on the middle card: centred, 4rem wider than the card (over the side cards' edges),
 * bottom-anchored with its natural height so it may overflow the top by up to ~2.75rem
 * (taller images shrink to fit that, object-contain + object-bottom).
 */
const HIDDEN_IMAGE_CLASS =
  "pointer-events-none absolute -bottom-1 left-1/2 z-10 h-auto max-h-[calc(100%+3rem)] w-[calc(100%+4rem)] max-w-none -translate-x-1/2 object-contain object-bottom";

/** What replaces a team's points while the scoreboard is hidden. */
const HIDDEN_POINTS = "-";

/**
 * While `hidden`, pins the ranking so live-score updates stop reshuffling the cards
 * before the reveal: to `savedOrder` (the live order saved when "Hide" was chosen —
 * the same on every phone and every load) when there is one, else to the order the
 * teams had the first time this rendered hidden. Teams the order doesn't name fall in
 * after it in their current rank order; unknown ids are skipped. Returns `ranked`
 * unchanged while not hidden, and clears the freeze so turning hiding back off ranks
 * live again.
 */
function useFrozenRanking(
  ranked: readonly PublicScheduleTeam[],
  hidden: boolean,
  savedOrder?: readonly string[],
): readonly PublicScheduleTeam[] {
  const frozenIds = useRef<readonly string[] | null>(null);
  if (!hidden) {
    frozenIds.current = null;
    return ranked;
  }
  if (!frozenIds.current) frozenIds.current = ranked.map((team) => team.id);
  const order = savedOrder && savedOrder.length > 0 ? savedOrder : frozenIds.current;
  const byId = new Map(ranked.map((team) => [team.id, team]));
  const head = order.map((id) => byId.get(id)).filter((team): team is PublicScheduleTeam => team !== undefined);
  const placed = new Set(head.map((team) => team.id));
  const tail = ranked.filter((team) => !placed.has(team.id));
  return [...head, ...tail];
}

/**
 * Visual column per rank (index 0 = 1st): 1st in the centre, 2nd left, 3rd
 * right. 2 teams → 2nd left, 1st right; 1 team → centred alone. All cards are
 * the same size.
 */
const PODIUM_ORDER = [2, 1, 3] as const;

const READABLE_SHADOW = "0 1px 3px rgb(0 0 0 / 0.7)";

function TeamCard({
  team,
  rank,
  hidden = false,
  coverImage,
  style,
}: {
  team: PublicScheduleTeam;
  rank: number;
  hidden?: boolean;
  /** Hidden points: an image shown whole over this card, under the "-". */
  coverImage?: string | null;
  style?: React.CSSProperties;
}) {
  const lang = usePublicLanguageCode();
  const color = teamColor(team);
  return (
    <li
      data-team={team.id}
      data-rank={rank}
      // z-10 when it carries the image: its overflow must paint over the side cards.
      className={cn("@container relative flex min-h-[8.5rem] min-w-0 flex-col items-center rounded-2xl border-2 px-1.5 pb-2.5 pt-3 text-center", coverImage && "z-10")}
      style={{
        borderColor: color,
        backgroundColor: "var(--background)",
        boxShadow: glow(color, 16, 30),
        ...style,
      }}
    >
      {/* The team's background artwork (Schedule tab → Teams), darkened so the
          emblem, name and points stay readable. */}
      <div className="absolute inset-0 overflow-hidden rounded-[14px]" aria-hidden>
        {team.background && (
          <img
            {...scheduleImage(team.background, "teamBackgroundSmall")}
            alt=""
            className="absolute inset-0 h-full w-full object-cover object-center"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-black/25 via-black/45 to-black/80" />
      </div>
      {/* The rank badge is hidden along with the points: the number would give the
          standings away before the reveal. */}
      {!hidden && (
        <span
          className="absolute -top-3 left-1/2 z-10 flex h-6 min-w-6 -translate-x-1/2 items-center justify-center rounded-full px-1.5 text-xs font-black"
          style={{ backgroundColor: color, color: "var(--background)" }}
        >
          <span className="sr-only">{t("scoreRank", lang)} </span>
          {rank}
        </span>
      )}
      {/* Hidden points: the image shown whole over the card, a bit wider than it and
          sitting on its bottom edge, so a tall image overflows upwards (capped);
          click-through. */}
      {/* The resized CDN copy (~35 KB WebP, transparency kept), not the multi-MB
          original upload: on festival networks the original could take long enough
          that the cards showed without it. A missing variant falls back to the original. */}
      {coverImage && (
        <img
          {...scheduleImage(coverImage, "teamBackgroundSmall")}
          alt=""
          aria-hidden
          decoding="async"
          data-hidden-points-image
          className={HIDDEN_IMAGE_CLASS}
        />
      )}
      {team.emblem && <img {...scheduleImage(team.emblem, "emblem")} alt="" className="relative mt-1 h-10 w-auto" />}
      {/* Shrinks with the card (container units) so long names in wide display
          fonts ("SPINVOKERS" in Orbitron) fit on one line instead of truncating. */}
      <span
        className="relative mt-1 w-full text-[clamp(7px,12cqw,11px)] font-bold uppercase leading-tight tracking-normal [overflow-wrap:anywhere]"
        style={{ color, fontFamily: "var(--font-heading)", textShadow: READABLE_SHADOW }}
      >
        {team.name || team.fullName}
      </span>
      {/* z-20: stays above the hidden-points image (z-10). */}
      <span className="relative z-20 mt-auto text-2xl font-black leading-tight text-white" style={{ textShadow: READABLE_SHADOW }}>
        {hidden ? HIDDEN_POINTS : team.points}
      </span>
      <span className="relative text-[10px] font-semibold uppercase text-white/80">{t("scorePoints", lang)}</span>
    </li>
  );
}

export function AppScoreboard({ schedule, scoresHidden = false, hiddenImage, hiddenOrder, className, livePreview }: AppScoreboardProps) {
  const lang = usePublicLanguageCode();
  const teams = useFrozenRanking(rankTeams(useLiveTeams(schedule.teams, livePreview)), scoresHidden, hiddenOrder);
  if (teams.length === 0) return null;
  const podium = teams.slice(0, 3);
  const rest = teams.slice(3);

  return (
    <section aria-label={t("scoreboard", lang)} data-app-scoreboard className={cn("mx-auto w-full max-w-md px-6 pt-8", className)}>
      <ol
        className={cn(
          "grid items-stretch gap-2",
          podium.length === 1 ? "mx-auto max-w-[9rem] grid-cols-1" : podium.length === 2 ? "grid-cols-2" : "grid-cols-3",
        )}
      >
        {podium.map((team, index) => (
          <TeamCard
            key={team.id}
            team={team}
            rank={index + 1}
            hidden={scoresHidden}
            // The middle card (1st, centred) carries the hidden-points image.
            coverImage={scoresHidden && index === 0 ? hiddenImage : null}
            style={{ order: PODIUM_ORDER[index] }}
          />
        ))}
      </ol>
      {rest.length > 0 && (
        <ol start={4} className="mt-5 grid grid-cols-3 gap-2">
          {rest.map((team, index) => (
            <TeamCard key={team.id} team={team} rank={index + 4} hidden={scoresHidden} />
          ))}
        </ol>
      )}
    </section>
  );
}
