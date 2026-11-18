/**
 * @file PublicProfileCard.tsx
 * @description The attendee's public profile as a festival card: the team's artwork
 * washed in its colour, its emblem (or the person's photo), the name in the heading font
 * with the colour's neon, the team as a pill in its colour, the Instagram handle and — for
 * an artist (schema 26) — a tappable link image that opens their webpage: a small version of
 * the full-screen page the wristband's QR code opens (wristband-profile.mjs). The account
 * sheet shows it as its live preview (name, Instagram, team); `/manage` previews a person's
 * whole public profile with it. Without a team it falls back to the theme accent. Export-safe.
 */
import { glow, teamColor } from "@/lib/public/festival-style";
import { scheduleImage } from "@/lib/public/schedule-images";
import type { PublicScheduleTeam } from "@/lib/public/schedule";
import { getSocialIcon } from "@/components/public/social-icons";
import { TEXT_SHADOW } from "./account-ui";

/** An https URL's hostname, else the URL itself (a label for the plain website link). */
function hostLabel(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

export function PublicProfileCard({
  name,
  instagram,
  team,
  teamName,
  photoUrl,
  bio,
  website,
  linkImage,
}: {
  name: string;
  instagram?: string | null;
  team?: PublicScheduleTeam | null;
  /** The person's team as stored, shown when it matches no festival team. */
  teamName?: string | null;
  /** Schema 2 profile fields, shown when set (the organizer-managed preview on `/manage`). */
  photoUrl?: string | null;
  bio?: string | null;
  website?: string | null;
  /** Schema 26: an artist's link-box image; opens `website` when both are set. */
  linkImage?: string | null;
}) {
  const color = team ? teamColor(team) : "var(--accent)";
  const label = team ? team.fullName || team.name : teamName;
  const site = website?.trim() || null;
  const box = linkImage?.trim() && site ? { image: linkImage.trim(), href: site } : null;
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
        {photoUrl ? (
          <span className="relative mb-2">
            <img src={photoUrl} alt="" width={96} height={96} className="h-24 w-24 rounded-full object-cover" style={{ border: `3px solid ${color}`, boxShadow: `0 0 0 6px color-mix(in srgb, ${color} 25%, transparent), ${glow(color, 36, 60)}` }} />
            {team?.emblem && <img {...scheduleImage(team.emblem, "emblem")} alt="" className="absolute -bottom-1.5 -right-3.5 h-11 w-auto" />}
          </span>
        ) : (
          team?.emblem && <img {...scheduleImage(team.emblem, "emblem")} alt="" className="mb-2 h-20 w-auto" />
        )}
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
        {bio && <p className="mt-1 line-clamp-3 whitespace-pre-line text-base leading-snug opacity-90 [overflow-wrap:anywhere]">{bio}</p>}
        {(instagram || (site && !box)) && (
          <p className="mt-1 flex flex-wrap items-center justify-center gap-2.5">
            {instagram && (
              <span className="inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-base font-semibold" style={{ backgroundColor: "rgb(255 255 255 / 0.12)", border: "1px solid rgb(255 255 255 / 0.22)" }}>
                {getSocialIcon("instagram")}@{instagram}
              </span>
            )}
            {site && !box && (
              <a href={site} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-base font-semibold" style={{ backgroundColor: "rgb(255 255 255 / 0.12)", border: "1px solid rgb(255 255 255 / 0.22)" }}>
                {hostLabel(site)}
              </a>
            )}
          </p>
        )}
        {box && (
          <a
            href={box.href}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="mt-1 block w-full max-w-[20rem] overflow-hidden rounded-2xl"
            style={{ border: "1px solid rgb(255 255 255 / 0.22)", boxShadow: `${glow(color, 24, 40)}, 0 8px 20px rgb(0 0 0 / 0.45)` }}
            data-testid="profile-link-box"
          >
            <img src={box.image} alt={name} className="block max-h-44 w-full object-cover" />
          </a>
        )}
      </div>
    </div>
  );
}
