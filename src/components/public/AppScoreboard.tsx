/**
 * @file AppScoreboard.tsx
 * @description App-mode home scoreboard (Admin → App mode → Teams & scores): the
 * top three teams on a podium above the AppMenu — 1st in the centre and raised,
 * 2nd on the left, 3rd on the right (each card shows rank, emblem, name and
 * points). Any further teams follow in a compact row below. Teams and points
 * come from the page's Schedule section (Schedule tab → Teams). The list stays in
 * rank order in the DOM (screen readers read 1st, 2nd, 3rd); only CSS `order`
 * moves the cards into podium positions. Renders nothing without teams. Reads
 * the theme CSS variables set by PageChrome; team glow follows the schedule's
 * glow setting. Export-safe.
 */

import { glow, teamColor } from "@/lib/public/festival-style";
import { rankTeams, type PublicSchedule, type PublicScheduleTeam } from "@/lib/public/schedule";
import { cn } from "@/lib/utils";

interface AppScoreboardProps {
  schedule: PublicSchedule;
  className?: string;
}

/**
 * Podium look per rank (index 0 = 1st): visual column, step height and sizes.
 * 2 teams → 2nd left, 1st right; 1 team → centred alone.
 */
const PODIUM = [
  { order: 2, card: "pt-4 pb-7", emblem: "h-14", points: "text-3xl" },
  { order: 1, card: "pt-3 pb-4", emblem: "h-10", points: "text-2xl" },
  { order: 3, card: "pt-3 pb-2", emblem: "h-9", points: "text-xl" },
] as const;

const CARD_STYLE = {
  backgroundColor: "color-mix(in srgb, var(--background) 70%, transparent)",
  backdropFilter: "blur(12px)",
  WebkitBackdropFilter: "blur(12px)",
};

function TeamCard({
  team,
  rank,
  glowOn,
  className,
  emblemClass = "h-8",
  pointsClass = "text-xl",
  style,
}: {
  team: PublicScheduleTeam;
  rank: number;
  glowOn: boolean;
  className?: string;
  emblemClass?: string;
  pointsClass?: string;
  style?: React.CSSProperties;
}) {
  const color = teamColor(team);
  return (
    <li
      data-team={team.id}
      data-rank={rank}
      className={cn("@container relative flex min-w-0 flex-col items-center rounded-2xl border-2 px-1.5 text-center", className)}
      style={{ ...CARD_STYLE, borderColor: color, boxShadow: glowOn ? glow(color, 16, 30) : undefined, ...style }}
    >
      <span
        className="absolute -top-3 left-1/2 flex h-6 min-w-6 -translate-x-1/2 items-center justify-center rounded-full px-1.5 text-xs font-black"
        style={{ backgroundColor: color, color: "var(--background)" }}
      >
        <span className="sr-only">Rank </span>
        {rank}
      </span>
      {team.emblem && <img src={team.emblem} alt="" className={cn("mt-1 w-auto", emblemClass)} />}
      {/* Shrinks with the card (container units) so long names in wide display
          fonts ("SPINVOKERS" in Orbitron) fit on one line instead of truncating. */}
      <span
        className="mt-1 w-full text-[clamp(7px,12cqw,11px)] font-bold uppercase leading-tight tracking-normal [overflow-wrap:anywhere]"
        style={{ color, fontFamily: "var(--font-heading)" }}
      >
        {team.name || team.fullName}
      </span>
      <span className={cn("font-black leading-tight", pointsClass)} style={{ color: "var(--heading-color)" }}>
        {team.points}
      </span>
      <span className="text-[10px] font-semibold uppercase opacity-70" style={{ color: "var(--heading-color)" }}>
        Points
      </span>
    </li>
  );
}

export function AppScoreboard({ schedule, className }: AppScoreboardProps) {
  const teams = rankTeams(schedule.teams);
  if (teams.length === 0) return null;
  const podium = teams.slice(0, 3);
  const rest = teams.slice(3);

  return (
    <section aria-label="Scoreboard" data-app-scoreboard className={cn("mx-auto w-full max-w-md px-6 pt-8", className)}>
      <ol
        className={cn(
          "grid items-end gap-2",
          podium.length === 1 ? "mx-auto max-w-[9rem] grid-cols-1" : podium.length === 2 ? "grid-cols-2" : "grid-cols-3",
        )}
      >
        {podium.map((team, index) => {
          const slot = PODIUM[index] ?? PODIUM[2];
          return (
            <TeamCard
              key={team.id}
              team={team}
              rank={index + 1}
              glowOn={schedule.teamGlow}
              className={slot.card}
              emblemClass={slot.emblem}
              pointsClass={slot.points}
              style={{ order: slot.order }}
            />
          );
        })}
      </ol>
      {rest.length > 0 && (
        <ol start={4} className="mt-5 grid grid-cols-3 gap-2">
          {rest.map((team, index) => (
            <TeamCard key={team.id} team={team} rank={index + 4} glowOn={schedule.teamGlow} className="pt-3 pb-2" />
          ))}
        </ol>
      )}
    </section>
  );
}
