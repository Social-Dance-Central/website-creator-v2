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
 * the theme CSS variables set by PageChrome; team glow follows the schedule's
 * glow setting. The optional competition logo (Schedule tab → Teams) sits
 * under the cards and comes and goes with the scoreboard. Export-safe.
 */

import { glow, teamColor } from "@/lib/public/festival-style";
import { cdnImage, handleImgVariantError, imgVariantRecoveryRef } from "@/lib/public/image-cdn";
import { scheduleImage } from "@/lib/public/schedule-images";
import { rankTeams, type PublicSchedule, type PublicScheduleTeam } from "@/lib/public/schedule";
import { useLiveTeams } from "@/hooks/public/use-live-scores";
import { cn } from "@/lib/utils";
import { t } from "@/lib/public/ui-strings";
import { usePublicLanguageCode } from "./PublicLanguageContext";

interface AppScoreboardProps {
  schedule: PublicSchedule;
  /** Alt text for the competition logo when the schedule sets none (the page tagline). */
  logoFallbackAlt?: string;
  className?: string;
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
  glowOn,
  style,
}: {
  team: PublicScheduleTeam;
  rank: number;
  glowOn: boolean;
  style?: React.CSSProperties;
}) {
  const lang = usePublicLanguageCode();
  const color = teamColor(team);
  return (
    <li
      data-team={team.id}
      data-rank={rank}
      className="@container relative flex min-h-[8.5rem] min-w-0 flex-col items-center rounded-2xl border-2 px-1.5 pb-2.5 pt-3 text-center"
      style={{
        borderColor: color,
        backgroundColor: "var(--background)",
        boxShadow: glowOn ? glow(color, 16, 30) : undefined,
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
      <span
        className="absolute -top-3 left-1/2 z-10 flex h-6 min-w-6 -translate-x-1/2 items-center justify-center rounded-full px-1.5 text-xs font-black"
        style={{ backgroundColor: color, color: "var(--background)" }}
      >
        <span className="sr-only">{t("scoreRank", lang)} </span>
        {rank}
      </span>
      {team.emblem && <img {...scheduleImage(team.emblem, "emblem")} alt="" className="relative mt-1 h-10 w-auto" />}
      {/* Shrinks with the card (container units) so long names in wide display
          fonts ("SPINVOKERS" in Orbitron) fit on one line instead of truncating. */}
      <span
        className="relative mt-1 w-full text-[clamp(7px,12cqw,11px)] font-bold uppercase leading-tight tracking-normal [overflow-wrap:anywhere]"
        style={{ color, fontFamily: "var(--font-heading)", textShadow: READABLE_SHADOW }}
      >
        {team.name || team.fullName}
      </span>
      <span className="relative mt-auto text-2xl font-black leading-tight text-white" style={{ textShadow: READABLE_SHADOW }}>
        {team.points}
      </span>
      <span className="relative text-[10px] font-semibold uppercase text-white/80">{t("scorePoints", lang)}</span>
    </li>
  );
}

export function AppScoreboard({ schedule, logoFallbackAlt, className }: AppScoreboardProps) {
  const lang = usePublicLanguageCode();
  const teams = rankTeams(useLiveTeams(schedule.teams));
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
            glowOn={schedule.teamGlow}
            style={{ order: PODIUM_ORDER[index] }}
          />
        ))}
      </ol>
      {rest.length > 0 && (
        <ol start={4} className="mt-5 grid grid-cols-3 gap-2">
          {rest.map((team, index) => (
            <TeamCard key={team.id} team={team} rank={index + 4} glowOn={schedule.teamGlow} />
          ))}
        </ol>
      )}
      {schedule.competitionLogo && (
        <img
          src={cdnImage(schedule.competitionLogo, { width: 800, profile: "nearLossless" })}
          alt={schedule.competitionLogoAlt ?? logoFallbackAlt ?? ""}
          decoding="async"
          ref={imgVariantRecoveryRef(schedule.competitionLogo)}
          onError={handleImgVariantError(schedule.competitionLogo)}
          data-competition-logo
          className="mx-auto mt-4 h-auto max-h-28 w-full max-w-xs object-contain"
        />
      )}
    </section>
  );
}
