/**
 * @file PublicProfileCard.tsx
 * @description The attendee's public profile as a festival card: the team's artwork
 * (darkened), its emblem, the name in the heading font, the team in its colour and the
 * Instagram handle — the look of the scoreboard's team cards (AppScoreboard). The account
 * sheet shows it as the live preview of what the wristband's QR code opens. Without a team
 * it falls back to the theme accent. Export-safe.
 */
import { glow, teamColor } from "@/lib/public/festival-style";
import { scheduleImage } from "@/lib/public/schedule-images";
import type { PublicScheduleTeam } from "@/lib/public/schedule";
import { getSocialIcon } from "@/components/public/social-icons";
import { TEXT_SHADOW } from "./account-ui";

export function PublicProfileCard({
  name,
  instagram,
  team,
  teamName,
}: {
  name: string;
  instagram?: string | null;
  team?: PublicScheduleTeam | null;
  /** The person's team as stored, shown when it matches no festival team. */
  teamName?: string | null;
}) {
  const color = team ? teamColor(team) : "var(--accent)";
  const label = team ? team.fullName || team.name : teamName;
  return (
    <div
      className="relative overflow-hidden rounded-3xl border-2 text-center text-white"
      style={{ borderColor: color, boxShadow: glow(color, 24, 35), backgroundColor: "var(--background)" }}
      data-testid="profile-card"
    >
      <div className="absolute inset-0" aria-hidden>
        {team?.background && <img {...scheduleImage(team.background, "teamBackgroundSmall")} alt="" className="h-full w-full object-cover object-center" />}
        <div className="absolute inset-0 bg-gradient-to-b from-black/20 via-black/55 to-black/85" />
      </div>
      <div className="relative flex min-h-[15rem] flex-col items-center justify-end gap-2 px-6 pb-7 pt-8">
        {team?.emblem && <img {...scheduleImage(team.emblem, "emblem")} alt="" className="mb-2 h-20 w-auto" />}
        <p className="text-3xl font-black leading-tight [overflow-wrap:anywhere]" style={{ fontFamily: "var(--font-heading)", textShadow: TEXT_SHADOW }}>
          {name}
        </p>
        {label && (
          <p className="text-base font-bold uppercase tracking-widest" style={{ color, fontFamily: "var(--font-heading)", textShadow: TEXT_SHADOW }}>
            {label}
          </p>
        )}
        {instagram && (
          <p className="mt-1 inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-base font-semibold" style={{ backgroundColor: "rgb(0 0 0 / 0.45)" }}>
            {getSocialIcon("instagram")}@{instagram}
          </p>
        )}
      </div>
    </div>
  );
}
