/**
 * @file PublicProfileCard.tsx
 * @description The attendee's public profile as a festival card: the team's artwork
 * washed in its colour, its emblem (or the person's photo), the name in the heading font
 * with the colour's neon, the team as a pill in its colour, the Instagram handle, bio and — for
 * an artist (schema 26) — a tappable link image that opens their webpage: a small version of
 * the full-screen page the wristband's QR code opens (wristband-profile.mjs). The account
 * sheet shows it as its live preview (name, Instagram, team); `/manage` previews a person's
 * whole public profile with it, full-screen (`fullScreen` + a Back button instead of the page's
 * "Open app"). Without a team it falls back to the theme accent. Export-safe.
 */
import { ArrowLeft } from "lucide-react";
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
  fullScreen = false,
  onBack,
  backLabel = "Back",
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
  /** Fill the screen like the real profile page (the `/manage` preview), rather than a card. */
  fullScreen?: boolean;
  /** With `fullScreen`: show a Back button where the real page shows "Open app". */
  onBack?: () => void;
  backLabel?: string;
}) {
  const color = team ? teamColor(team) : "var(--accent)";
  const label = team ? team.fullName || team.name : teamName;
  // The profile shows the first name only (the photo still matches on the full name).
  // Leading emoji or symbols are stripped so "🎉 Alex Rivera" shows "Alex", not the emoji.
  const firstName = name.trim().split(/\s+/).map((w) => w.replace(/^[^\p{L}\p{N}]+/u, "")).find((w) => w.length > 0) || name.trim();
  const site = website?.trim() || null;
  const box = linkImage?.trim() && site ? { image: linkImage.trim(), href: site } : null;

  const backdrop = (
    <>
      {team?.background && <img {...scheduleImage(team.background, "teamBackgroundSmall")} alt="" className="h-full w-full object-cover object-center" />}
      <div
        className="absolute inset-0"
        style={{ background: `radial-gradient(120% 70% at 50% 0%, color-mix(in srgb, ${color} 55%, transparent), transparent 70%), linear-gradient(to bottom, rgb(10 10 15 / 0.25), color-mix(in srgb, ${color} 18%, transparent) 40%, rgb(10 10 15 / 0.92) 85%)` }}
      />
    </>
  );

  const content = (
    <>
      {photoUrl ? (
        <span className="relative mb-2">
          {/* Fixed circle; the image inside is zoomed so a full-body cutout shows the face bigger. */}
          <span className="block h-36 w-36 overflow-hidden rounded-full" style={{ border: `3px solid ${color}`, boxShadow: `0 0 0 6px color-mix(in srgb, ${color} 25%, transparent), ${glow(color, 36, 60)}` }}>
            <img src={photoUrl} alt="" width={144} height={144} className="h-full w-full object-cover object-top" style={{ transform: "scale(1.32)", transformOrigin: "top center" }} />
          </span>
          {team?.emblem && <img {...scheduleImage(team.emblem, "emblem")} alt="" className="absolute -bottom-1.5 -right-3.5 h-12 w-auto" />}
        </span>
      ) : (
        team?.emblem && <img {...scheduleImage(team.emblem, "emblem")} alt="" className="mb-2 h-20 w-auto" />
      )}
      <p
        className="text-3xl font-black uppercase leading-tight tracking-wider [overflow-wrap:anywhere]"
        style={{ fontFamily: "var(--font-heading)", textShadow: `${glow(color, 6, 70)}, ${glow(color, 22, 45)}, ${TEXT_SHADOW}` }}
      >
        {firstName}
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
          className="mx-auto mt-2 block w-full max-w-[15rem] overflow-hidden rounded-2xl"
          style={{ border: "1px solid rgb(255 255 255 / 0.22)", boxShadow: `${glow(color, 26, 40)}, 0 8px 20px rgb(0 0 0 / 0.5)` }}
          data-testid="profile-link-box"
        >
          <img src={box.image} alt={name} className="block w-full" />
        </a>
      )}
    </>
  );

  if (fullScreen) {
    return (
      <div
        className="fixed inset-0 z-50 flex flex-col overflow-y-auto text-center text-white"
        style={{ backgroundColor: `color-mix(in srgb, ${color} 22%, #0a0a0f)` }}
        data-testid="profile-card"
      >
        <div className="pointer-events-none fixed inset-0" aria-hidden>
          {backdrop}
        </div>
        <div className="relative flex flex-1 flex-col items-center justify-center gap-3 px-6 pb-6 pt-[max(2rem,env(safe-area-inset-top))]">
          {content}
        </div>
        {onBack && (
          <div className="relative px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-2">
            <button
              type="button"
              onClick={onBack}
              className="flex w-full items-center justify-center gap-2 rounded-full px-6 py-3.5 text-base font-bold uppercase tracking-widest text-white"
              style={{ background: `linear-gradient(rgb(0 0 0 / 0.18), rgb(0 0 0 / 0.18)), ${color === "var(--accent)" ? "var(--accent)" : color}`, boxShadow: glow(color, 28, 55), fontFamily: "var(--font-heading)", textShadow: TEXT_SHADOW }}
              data-testid="profile-preview-back"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" /> {backLabel}
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className="relative overflow-hidden rounded-3xl border-2 text-center text-white"
      style={{ borderColor: color, boxShadow: glow(color, 24, 35), backgroundColor: `color-mix(in srgb, ${color} 22%, #0a0a0f)` }}
      data-testid="profile-card"
    >
      <div className="absolute inset-0" aria-hidden>
        {backdrop}
      </div>
      <div className="relative flex min-h-[15rem] flex-col items-center justify-end gap-2 px-6 pb-7 pt-8">
        {content}
      </div>
    </div>
  );
}
