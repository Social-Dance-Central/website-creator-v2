/**
 * @file AccountHome.tsx
 * @description The signed-in account sheet, as an app screen (Accounts plugin, festival
 * schemas 14–16): the person under an avatar ringed in their team's colour; their team as a
 * festival card (artwork, emblem, THEIR OWN points big with an encouraging line — only they
 * see them, never the public profile; no team points — the pass kind and the wristband);
 * under it, their team's private WhatsApp group when the organizers added one (schema 24);
 * the choice when several tickets share the email (only admins unlink a ticket, in /manage)
 * and, once chosen, "Add emails to your friends' tickets" for the others (schema 18); the
 * public profile switch with "Edit profile"; sign out. Tapping the team and points opens the
 * full-screen profile page (`/<wristband id>`) when it is public, else "Edit profile". Little text: a short line only where the attendee must act. Without a
 * pass on the project (before schema 14) it shows just the name. Export-safe.
 */
import { ChevronRight, MessageCircle, QrCode, Users } from "lucide-react";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import type { AttendeeAccount } from "@/lib/public/attendee-account";
import type { FestivalPass, PassApi, PassState } from "@/lib/public/attendee-pass";
import { glow, teamColor } from "@/lib/public/festival-style";
import { scheduleImage } from "@/lib/public/schedule-images";
import type { PublicScheduleTeam } from "@/lib/public/schedule";
import { tp } from "@/lib/public/ui-strings-pass";
import { t } from "@/lib/public/ui-strings";
import { FIELD_STYLE, SECONDARY_CLASS, TEXT_SHADOW, findTeam, initials } from "./account-ui";
import type { FestivalPassHook } from "./use-festival-pass";

/** The kinds of the pass's valid tickets ("Full pass"), else their ticket types. */
export function passLabel(pass: FestivalPass): string {
  const labels = pass.tickets.filter((t) => t.status === "valid").map((t) => t.pass_kind ?? t.ticket_type ?? "");
  return [...new Set(labels.filter(Boolean))].join(" · ");
}

/** Where tapping the card opens the profile: its full-screen page (public, with a wristband), else the editor and its preview. */
function profileTarget(pass: FestivalPass, onEditProfile: () => void): { href: string } | { onClick: () => void } | null {
  if (pass.wristband_id && pass.profile_public === true) return { href: `/${pass.wristband_id}` };
  return pass.profile_public !== undefined ? { onClick: onEditProfile } : null;
}

function TeamPassCard({ pass, team, onShowPass, onEditProfile }: { pass: FestivalPass; team: PublicScheduleTeam | null; onShowPass: () => void; onEditProfile: () => void }) {
  const lang = usePublicLanguageCode();
  const color = team ? teamColor(team) : "var(--accent)";
  const label = passLabel(pass);
  const target = profileTarget(pass, onEditProfile);
  const top = (
    <>
      <span className="flex items-center gap-4">
        {team?.emblem && <img {...scheduleImage(team.emblem, "emblem")} alt="" className="h-14 w-auto" />}
        <span className="min-w-0 flex-1">
          {(team || pass.team) && (
            <span className="block truncate text-lg font-bold uppercase" style={{ color, fontFamily: "var(--font-heading)", textShadow: TEXT_SHADOW }}>
              {team ? team.name || team.fullName : pass.team}
            </span>
          )}
          {/* Always encouraging, about the person's own points (never the team's). */}
          {pass.points !== undefined && (
            <span className="block text-base font-semibold opacity-95" style={{ textShadow: TEXT_SHADOW }} data-points-cheer>
              {tp(pass.points > 0 ? "passPointsGreat" : "passPointsStart", lang)}
            </span>
          )}
        </span>
        {target && <ChevronRight className="h-6 w-6 shrink-0 opacity-80" aria-hidden />}
      </span>
      {pass.points !== undefined && (
        <span className="mt-3 flex items-baseline gap-2" style={{ textShadow: TEXT_SHADOW }} data-testid="my-points">
          <span className="text-5xl font-black leading-none">{pass.points}</span>
          <span className="text-base font-semibold uppercase opacity-90">{tp("passPoints", lang)}</span>
        </span>
      )}
    </>
  );
  const topClass = "relative block w-full px-5 pt-5 text-left";
  return (
    <div
      className="relative overflow-hidden rounded-3xl border-2 text-white"
      style={{ borderColor: color, boxShadow: glow(color, 20, 30), backgroundColor: "var(--background)" }}
      data-testid="team-pass"
    >
      <div className="absolute inset-0" aria-hidden>
        {team?.background && <img {...scheduleImage(team.background, "teamBackgroundSmall")} alt="" className="h-full w-full object-cover object-center" />}
        <div className="absolute inset-0 bg-gradient-to-b from-black/25 via-black/50 to-black/85" />
      </div>
      {/* The team and points open the profile: the full-screen page the wristband's QR code opens. */}
      {target && "href" in target ? (
        <a href={target.href} className={topClass} data-testid="profile-open">{top}</a>
      ) : target ? (
        <button type="button" onClick={target.onClick} className={topClass} data-testid="profile-open">{top}</button>
      ) : (
        <div className={topClass}>{top}</div>
      )}
      {/* The pass opens its QR code (and the desk code under it) for the entrance. */}
      <button
        type="button"
        onClick={onShowPass}
        className="relative mt-4 flex w-full items-center gap-3 border-t border-white/15 px-5 py-3 text-left text-base"
        style={{ textShadow: TEXT_SHADOW }}
        aria-label={tp("passShowQr", lang)}
        data-testid="pass-button"
      >
        <span className="min-w-0 flex-1">
          {label && <span className="block font-semibold">{label}</span>}
          <span className="block opacity-90">{pass.wristband_id ? tp("passWristband", lang, { id: pass.wristband_id }) : tp("passNoWristband", lang)}</span>
        </span>
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-black" aria-hidden>
          <QrCode className="h-7 w-7" />
        </span>
      </button>
    </div>
  );
}

/** Schema 24: the private WhatsApp group of the person's own team, under their points. */
function TeamGroupCard({ url, color }: { url: string; color: string }) {
  const lang = usePublicLanguageCode();
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="flex w-full items-center gap-4 rounded-3xl border-2 px-5 py-4 text-left"
      style={{ borderColor: color, boxShadow: glow(color, 12, 40) }}
      data-testid="team-group"
    >
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#25D366] text-white" aria-hidden>
        <MessageCircle className="h-7 w-7" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-base font-bold">{tp("passTeamGroup", lang)}</span>
        <span className="block text-base opacity-75">{tp("passTeamGroupJoin", lang)}</span>
      </span>
      <ChevronRight className="h-6 w-6 shrink-0 opacity-80" aria-hidden />
    </a>
  );
}

/** The public profile row: a switch, and the way into the editor. */
function ProfileRow({ pass, color, busy, onToggle, onEdit }: { pass: FestivalPass; color: string; busy: boolean; onToggle: (on: boolean) => void; onEdit: () => void }) {
  const lang = usePublicLanguageCode();
  const on = pass.profile_public === true;
  return (
    <div className="rounded-2xl" style={FIELD_STYLE} data-profile-row>
      <div className="flex items-center gap-3 px-4 py-3">
        <div className="min-w-0 flex-1">
          <p className="text-base font-semibold" id="profile-switch-label">{tp("profileTitle", lang)}</p>
          <p className="text-base opacity-75">{tp("profileHint", lang)}</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-labelledby="profile-switch-label"
          disabled={busy}
          onClick={() => { onToggle(!on); }}
          className="relative h-8 w-14 shrink-0 rounded-full border-2 transition-colors disabled:opacity-60"
          style={{ borderColor: on ? color : "color-mix(in srgb, var(--heading-color) 35%, transparent)", backgroundColor: on ? color : "transparent" }}
        >
          <span
            className="absolute top-1/2 h-6 w-6 -translate-y-1/2 rounded-full transition-all"
            style={{ left: on ? "calc(100% - 1.625rem)" : "0.125rem", backgroundColor: on ? "var(--background)" : "color-mix(in srgb, var(--heading-color) 55%, transparent)" }}
          />
        </button>
      </div>
      <button
        type="button"
        onClick={onEdit}
        className="flex w-full items-center justify-between border-t px-4 py-3 text-base font-semibold"
        style={{ borderColor: "color-mix(in srgb, var(--heading-color) 20%, transparent)" }}
      >
        {tp("profileEdit", lang)}
        <ChevronRight className="h-5 w-5" aria-hidden />
      </button>
    </div>
  );
}

export function AccountHome({
  api,
  account,
  teams,
  pass: passHook,
  onEditProfile,
  onShowPass,
  friendTickets = 0,
  onFriendTickets,
  onEditName,
  onSignOut,
}: {
  api: PassApi;
  account: AttendeeAccount;
  teams: readonly PublicScheduleTeam[];
  pass: FestivalPassHook;
  onEditProfile: () => void;
  /** Open the pass QR screen. */
  onShowPass: () => void;
  /** How many other tickets were bought with this email (schema 18; 0 hides the row). */
  friendTickets?: number;
  onFriendTickets?: () => void;
  onEditName: () => void;
  onSignOut: () => void;
}) {
  const lang = usePublicLanguageCode();
  const { state, failed, act } = passHook;
  const pass = state?.pass ?? null;
  const found = findTeam(teams, pass?.team);
  const color = found ? teamColor(found) : "var(--accent)";
  const name = pass?.public_name || account.displayName || pass?.name || account.email;
  const run = (task: () => Promise<PassState | null>) => {
    void act(task).catch(() => {});
  };

  return (
    <div className="space-y-5" data-testid="account-home">
      <div className="flex items-center gap-4 pr-8">
        <span
          className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border-[3px] text-xl font-black"
          style={{ borderColor: color, boxShadow: glow(color, 12, 40), fontFamily: "var(--font-heading)" }}
          aria-hidden
        >
          {initials(name)}
        </span>
        <div className="min-w-0">
          <p className="truncate text-xl font-bold" style={{ fontFamily: "var(--font-heading)" }}>{name}</p>
          <p className="truncate text-base opacity-70">{account.email}</p>
        </div>
      </div>

      {state === undefined && !failed && <p className="text-base opacity-75" role="status">{tp("passLoading", lang)}</p>}
      {failed && <p className="text-base" role="alert">{tp("passError", lang)}</p>}

      {pass && <TeamPassCard pass={pass} team={found} onShowPass={onShowPass} onEditProfile={onEditProfile} />}
      {pass?.team_group_url && <TeamGroupCard url={pass.team_group_url} color={color} />}
      {pass && friendTickets > 0 && onFriendTickets && (
        <button type="button" onClick={onFriendTickets} className="flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-left text-base font-semibold" style={FIELD_STYLE} data-testid="friend-tickets-button">
          <Users className="h-5 w-5 shrink-0" aria-hidden />
          <span className="min-w-0 flex-1">{tp("friendsAdd", lang)}</span>
          <span className="shrink-0 opacity-75">{friendTickets}</span>
          <ChevronRight className="h-5 w-5 shrink-0 opacity-75" aria-hidden />
        </button>
      )}

      {state && !pass && state.candidates.length > 0 && (
        <div className="space-y-2" data-pass-choose>
          <p className="text-lg font-semibold">{tp("passChooseTitle", lang)}</p>
          {state.candidates.map((c) => (
            <button key={c.attendee_id} type="button" className="w-full rounded-2xl px-4 py-3 text-left text-base" style={FIELD_STYLE} onClick={() => { run(() => api.choose(c.attendee_id)); }}>
              <span className="block font-semibold">{c.name}</span>
              {c.ticket_types.length > 0 && <span className="block opacity-75">{c.ticket_types.join(", ")}</span>}
            </button>
          ))}
        </div>
      )}
      {state && !pass && state.candidates.length === 0 && (
        <p className="text-base leading-relaxed" data-pass-none>
          {tp("passNoTicket", lang, { email: account.email })} {tp("passAskEntrance", lang)}
        </p>
      )}

      {pass && pass.profile_public !== undefined && (
        <ProfileRow
          pass={pass}
          color={color}
          busy={false}
          onToggle={(on) => { run(() => api.updateProfile({ public: on, name: pass.public_name ?? "", instagram: pass.instagram ?? "" })); }}
          onEdit={onEditProfile}
        />
      )}
      {(!pass || pass.profile_public === undefined) && (
        <button type="button" className={SECONDARY_CLASS} style={FIELD_STYLE} onClick={onEditName}>
          {t("accountChangeName", lang)}
        </button>
      )}

      <button type="button" className={SECONDARY_CLASS} style={FIELD_STYLE} onClick={onSignOut}>
        {t("accountSignOut", lang)}
      </button>
    </div>
  );
}
