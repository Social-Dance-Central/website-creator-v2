/**
 * @file FactionsSection.tsx
 * @description Festival app: one card per faction of the page's schedule — its
 * artwork, a pulsing emblem, wordmark logo (or name), tagline and, optionally,
 * the faction's own sessions. Mirrors the Bachata Beyond app's Factions screen.
 * Data comes from the Schedule section (`scheduleFromSections`). Export-safe.
 */
import { factionColor, glow, neonGlowStyle } from "@/lib/public/festival-style";
import {
  sessionDayLabel,
  sessionPlace,
  sessionTime,
  sessionsForFaction,
  type PublicSchedule,
} from "@/lib/public/schedule";

interface FactionsSectionProps {
  /** The page's festival data, normalized at the SectionRenderer boundary. */
  schedule: PublicSchedule;
  showSessions: boolean;
}

const READABLE_SHADOW = "0 1px 3px rgb(0 0 0 / 0.55)";

export default function FactionsSection({ schedule, showSessions }: FactionsSectionProps) {
  if (schedule.factions.length === 0) {
    return <p className="text-muted-foreground">No factions added yet</p>;
  }
  return (
    <div className="space-y-8">
      {schedule.factions.map((faction) => {
        const color = factionColor(faction);
        const sessions = showSessions ? sessionsForFaction(schedule, faction.id) : [];
        return (
          <article
            key={faction.id}
            data-faction={faction.id}
            className="relative overflow-hidden rounded-3xl border-2 shadow-card"
            style={{ borderColor: color, boxShadow: glow(color, 28, 25) }}
          >
            {faction.background && (
              <div
                className="absolute inset-0 bg-cover bg-center"
                style={{ backgroundImage: `url(${faction.background})` }}
                aria-hidden
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-b from-black/30 via-black/55 to-background/95" aria-hidden />

            <div className="relative z-10 flex flex-col items-center px-5 pb-6 pt-6 text-center">
              {faction.emblem && (
                <img src={faction.emblem} alt="" className="h-40 w-auto animate-neon-pulse" style={neonGlowStyle(color)} />
              )}
              {faction.logo ? (
                <>
                  <h2 className="sr-only">{faction.fullName}</h2>
                  <img src={faction.logo} alt={faction.fullName} className="mt-4 w-full max-w-[16rem]" />
                </>
              ) : (
                <h2
                  className="mt-4 text-2xl font-black uppercase"
                  style={{ color, fontFamily: "var(--font-heading)", textShadow: READABLE_SHADOW }}
                >
                  {faction.fullName}
                </h2>
              )}
              {faction.tagline && (
                <p
                  className="mt-3 text-sm font-semibold uppercase tracking-widest"
                  style={{ color, textShadow: READABLE_SHADOW }}
                >
                  {faction.tagline}
                </p>
              )}

              {sessions.length > 0 && (
                <ul className="mt-5 w-full space-y-2 text-left">
                  {sessions.map((s) => (
                    <li key={s.id} className="rounded-xl border border-white/10 bg-background/70 px-4 py-3 backdrop-blur-sm">
                      <p className="font-semibold text-white">{s.title}</p>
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
