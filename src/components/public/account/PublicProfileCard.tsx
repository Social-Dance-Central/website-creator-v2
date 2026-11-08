/**
 * @file PublicProfileCard.tsx
 * @description The attendee's public profile as a festival card: the team's artwork
 * washed in its colour, its emblem, the name in the heading font with the colour's neon,
 * the team as a pill in its colour and the Instagram handle — a small version of the
 * full-screen page the wristband's QR code opens (wristband-profile.mjs), which the account
 * sheet shows as its live preview. Without a team it falls back to the theme accent.
 * Export-safe.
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
      style={{ borderColor: color, boxShadow: glow(color, 24, 35), backgroundColor: `color-mix(in srgb, ${color} 22%, #0a0a0f)` }}
      data-testid="profile-card"
    >
      <div className="absolute inset-0" aria-hidden>
        {team?.background && <img {...scheduleImage(team.background, "teamBackgroundSmall")} alt="" className="h-full w-full object-cover object-center" />}
        <div
          className="absolute inset-0"
          style={{ background: `radial-gradient(120% 70% at 50% 0%, color-mix(in srgb, ${color} 55%, transparent), transparent 70%), linear-gradient(to bottom, rgb(10 10 15 / 0.25), color-mix(in srgb, ${color} 18%, transparent) 40%, rgb(10 10 15 / 0.92) 85%)` }}
        />
      </div>
      <div className="relative flex min-h-[15rem] flex-col items-center justify-end gap-2 px-6 pb-7 pt-8">
        {team?.emblem && <img {...scheduleImage(team.emblem, "emblem")} alt="" className="mb-2 h-20 w-auto" />}
        <p
          className="text-3xl font-black uppercase leading-tight tracking-wider [overflow-wrap:anywhere]"
          style={{ fontFamily: "var(--font-heading)", textShadow: `${glow(color, 6, 70)}, ${glow(color, 22, 45)}, ${TEXT_SHADOW}` }}
        >
          {name}
        </p>
        {label && (
          <p
            className="rounded-full border-[1.5px] px-4 py-1.5 text-base font-bold uppercase tracking-widest"
            style={{ borderColor: color, backgroundColor: `color-mix(in srgb, ${color} 30%, transparent)`, boxShadow: glow(color, 18, 45), fontFamily: "var(--font-heading)", textShadow: TEXT_SHADOW }}
          >
            {label}
          </p>
        )}
        {instagram && (
          <p className="mt-1 inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-base font-semibold" style={{ backgroundColor: "rgb(255 255 255 / 0.12)", border: "1px solid rgb(255 255 255 / 0.22)" }}>
            {getSocialIcon("instagram")}@{instagram}
          </p>
        )}
      </div>
    </div>
  );
}
