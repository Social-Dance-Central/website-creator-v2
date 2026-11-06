/**
 * @file TeamsSection.tsx
 * @description Festival app: one card per team of the page's schedule — its
 * artwork, a pulsing emblem, wordmark logo (or name), tagline and, optionally,
 * the team's own sessions. Each card has a halo in the team colour.
 * Data comes from the Schedule section (`scheduleFromSections`). Export-safe.
 */
import { teamColor, glow, neonGlowStyle } from "@/lib/public/festival-style";
import { t } from "@/lib/public/ui-strings";
import { scheduleImage } from "@/lib/public/schedule-images";
import { usePublicLanguageCode } from "../PublicLanguageContext";
import {
  sessionDayLabel,
  sessionPlace,
  sessionTime,
  sessionsForTeam,
  type PublicSchedule,
} from "@/lib/public/schedule";

interface TeamsSectionProps {
  /** The page's festival data, normalized at the SectionRenderer boundary. */
  schedule: PublicSchedule;
  showSessions: boolean;
}

const READABLE_SHADOW = "0 1px 3px rgb(0 0 0 / 0.55)";

export default function TeamsSection({ schedule, showSessions }: TeamsSectionProps) {
  const lang = usePublicLanguageCode();
  if (schedule.teams.length === 0) {
    return <p className="text-muted-foreground">{t("teamsEmpty", lang)}</p>;
  }
  return (
    <div className="space-y-8">
      {schedule.teams.map((team) => {
        const color = teamColor(team);
        const sessions = showSessions ? sessionsForTeam(schedule, team.id) : [];
        return (
          <article
            key={team.id}
            data-team={team.id}
            className="relative overflow-hidden rounded-3xl border-2 shadow-card"
            style={{ borderColor: color, boxShadow: glow(color, 28, 25) }}
          >
            {team.background && (
              <img
                {...scheduleImage(team.background, "teamBackground")}
                alt=""
                className="absolute inset-0 h-full w-full object-cover object-center"
                loading="lazy"
                aria-hidden
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-b from-black/30 via-black/55 to-background/95" aria-hidden />

            <div className="relative z-10 flex flex-col items-center px-5 pb-6 pt-6 text-center">
              {team.emblem && (
                <img
                  {...scheduleImage(team.emblem, "emblem")}
                  alt=""
                  className="h-40 w-auto animate-neon-pulse"
                  style={neonGlowStyle(color)}
                />
              )}
              {team.logo ? (
                <>
                  <h2 className="sr-only">{team.fullName}</h2>
                  {/* The sr-only heading already names the team: the logo is decorative, so it is not read twice. */}
                  <img {...scheduleImage(team.logo, "teamLogo")} alt="" className="mt-4 w-full max-w-[16rem]" />
                </>
              ) : (
                <h2
                  className="mt-4 text-2xl font-black uppercase"
                  style={{ color, fontFamily: "var(--font-heading)", textShadow: READABLE_SHADOW }}
                >
                  {team.fullName}
                </h2>
              )}
              {team.tagline && (
                <p
                  className="mt-3 text-sm font-semibold uppercase tracking-widest"
                  style={{ color, textShadow: READABLE_SHADOW }}
                >
                  {team.tagline}
                </p>
              )}

              {sessions.length > 0 && (
                <ul className="mt-5 w-full space-y-2 text-left">
                  {sessions.map((s) => (
                    <li key={s.id} className="rounded-xl border border-foreground/10 bg-background/70 px-4 py-3 backdrop-blur-sm">
                      <p className="font-semibold text-foreground">{s.title}</p>
                      <p className="text-sm text-muted-foreground">
                        {[s.artists, [sessionDayLabel(s, schedule), sessionTime(s)].filter(Boolean).join(" "), sessionPlace(s, schedule)]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}
