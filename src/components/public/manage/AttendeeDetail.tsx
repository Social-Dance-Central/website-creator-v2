/**
 * @file AttendeeDetail.tsx
 * @description One person on `/manage` (the person-first entrance flow): name, desk
 * code, how they came in, their pass kind (schema 15: which wristband they get),
 * team and dance role, check-in and account status, their tickets, and the
 * wristband: attach one (scan or type it), or replace it with a reason — a lost or
 * damaged band is blocked for good (`assign_wristband()`, schema 14). A band printed
 * for another pass kind asks first. "Edit details" opens the form. Admins unlink the
 * person's app account (attendees cannot, schema 17). A ticket the buyer gave to a
 * friend's email (schema 18) says so; the door sets that email for someone without an app
 * account whose ticket email bought other tickets too (schema 23). Export-safe.
 */
import { useContext, useState, type SyntheticEvent } from "react";
import { ArrowLeft, Check, Eye, QrCode } from "lucide-react";
import { OrganizerApiError, type Attendee, type AttendeeKind, type OrganizerApi, type Ticket, type WristbandReplaceReason } from "@/lib/public/organizer-api";
import type { ManageStringKey } from "@/lib/public/manage-strings";
import { parseWristbandScan } from "@/lib/public/wristband-id";
import { artistByName } from "@/lib/public/schedule";
import { findTeam } from "@/components/public/account/account-ui";
import { PublicProfileCard } from "@/components/public/account/PublicProfileCard";
import { ErrorNotice } from "./ErrorNotice";
import { QrScannerView } from "./QrScannerView";
import { bandKindMismatch, canGiveTicket, formatRef, ghostButton, inputClass, passKindsOf, primaryButton, useManageText, type BandKinds, type PointsData } from "./manage-ui";
import { ManageArtistsContext, ManageTeamsContext, PersonPass } from "./PersonPass";
import { PointsControl } from "./PointsControl";

const KIND_KEY: Record<AttendeeKind, ManageStringKey> = {
  ticket: "kindTicket",
  guest: "kindGuest",
  door: "kindDoor",
  manual: "kindManual",
};

const REASONS: readonly [WristbandReplaceReason, ManageStringKey][] = [
  ["lost", "replaceLost"],
  ["damaged", "replaceDamaged"],
  ["swap", "replaceSwap"],
];

export function AttendeeDetail({
  api,
  attendee,
  tickets,
  bandKinds,
  points,
  onSaved,
  onEdit,
  canUnlink = false,
  sharedEmails,
  onBack,
}: {
  api: OrganizerApi;
  attendee: Attendee;
  tickets: readonly Ticket[];
  bandKinds: BandKinds;
  points?: PointsData;
  onSaved: (row: Attendee) => void;
  /** Undefined for staff: they do not edit people. */
  onEdit?: () => void;
  /** Admins only: unlink the person's app account, and preview their public profile. */
  canUnlink?: boolean;
  /** Ticket emails on more than one ticket (sharedTicketEmails): with it, the door may give this person's ticket to a friend's email. */
  sharedEmails?: ReadonlySet<string>;
  onBack: () => void;
}) {
  const text = useManageText();
  const teams = useContext(ManageTeamsContext);
  const artists = useContext(ManageArtistsContext);
  // The schedule/poster artist this person matches (by name): their photo and link card dress the
  // preview, the artist's own link card (Schedule → Artists) winning over the attendee's (schema 26).
  const artist = artistByName(artists, attendee.name);
  const artistLink = artist?.linkImage && artist.linkUrl ? artist : null;
  const [preview, setPreview] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [reason, setReason] = useState<WristbandReplaceReason>("lost");
  const [manual, setManual] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [attached, setAttached] = useState<string | null>(null);
  // A band printed for another pass kind, waiting for "Attach anyway".
  const [mismatch, setMismatch] = useState<{ id: string; kind: string } | null>(null);
  // The friend's email the door is typing (null = closed).
  const [giving, setGiving] = useState<string | null>(null);
  const [giveError, setGiveError] = useState<unknown>(null);
  const replacing = Boolean(attendee.wristband_id);
  const kinds = passKindsOf(tickets);
  const mayGive = sharedEmails !== undefined && canGiveTicket(attendee, tickets, sharedEmails);
  // A person who cannot sign in yet: not linked, and no email anywhere (own or on a ticket). Any staff
  // may add one so they can link their app account — organizer_set_assigned_email allows organizers,
  // not just admins (schema 19), and the sign-in/claim flow matches assigned_email.
  const linkable = attendee.user_id !== undefined && !attendee.user_id;
  const ticketEmail = tickets.some((t) => t.status === "valid" && Boolean(t.match_email));
  const needsEmail = linkable && !attendee.email && !ticketEmail;
  const showEmail = mayGive || needsEmail;

  const assign = async (raw: string, confirmed = false) => {
    if (busy) return;
    const parsed = parseWristbandScan(raw);
    if (!parsed) {
      setError(new OrganizerApiError("invalid", 400, "Not a wristband id.", "", "bad_wristband"));
      return;
    }
    if (parsed.id === attendee.wristband_id) {
      setScanning(false);
      return;
    }
    const bandKind = bandKinds.get(parsed.id);
    if (!confirmed && bandKindMismatch(bandKind, kinds)) {
      setError(null);
      setMismatch({ id: parsed.id, kind: bandKind ?? "" });
      return;
    }
    setMismatch(null);
    setBusy(true);
    setError(null);
    try {
      const row = await api.assignWristband(attendee.id, parsed.id, replacing ? { replaceReason: reason } : {});
      onSaved(row);
      setAttached(parsed.id);
      setScanning(false);
      setManual("");
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const unlink = async () => {
    if (busy || !window.confirm(text("confirmUnlink", { name: attendee.name }))) return;
    setBusy(true);
    setError(null);
    try {
      onSaved(await api.unlinkAccount(attendee.id));
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const give = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || giving === null) return;
    setBusy(true);
    setGiveError(null);
    try {
      onSaved(await api.setAssignedEmail(attendee.id, giving));
      setGiving(null);
    } catch (err) {
      setGiveError(err);
    } finally {
      setBusy(false);
    }
  };

  const submitManual = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (manual.trim()) void assign(manual);
  };

  const chip = (on: boolean, label: string) => (
    <span className={`rounded-full border px-2.5 py-1 text-sm ${on ? "border-green-300 bg-green-100 text-green-900" : "border-border text-muted-foreground"}`}>{label}</span>
  );

  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-4 text-card-foreground" data-testid="attendee-detail">
      <div className="flex items-start gap-2">
        <button type="button" onClick={onBack} className="rounded-full p-2" aria-label={text("back")}>
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
        </button>
        <div className="min-w-0">
          <h2 className="text-2xl font-bold leading-tight">{attendee.name}</h2>
          <p className="text-sm text-muted-foreground">
            {[attendee.ref && text("personCode", { ref: formatRef(attendee.ref) }), attendee.kind && text(KIND_KEY[attendee.kind]), attendee.email]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
      </div>

      {attendee.assigned_email && (
        <p className="text-sm" data-testid="detail-given-to">{text("givenTo", { email: attendee.assigned_email })}</p>
      )}

      <PersonPass attendee={attendee} tickets={tickets} testId="detail-pass" />

      <div className="flex flex-wrap gap-2">
        {attendee.checked_in_at !== undefined && chip(Boolean(attendee.checked_in_at), attendee.checked_in_at ? text("checkedIn") : text("notCheckedIn"))}
        {attendee.user_id !== undefined && chip(Boolean(attendee.user_id), attendee.user_id ? text("accountLinked") : text("noAccount"))}
        {canUnlink && attendee.user_id && (
          <button type="button" onClick={() => { void unlink(); }} disabled={busy} className={`${ghostButton} text-red-700`}>
            {text("unlinkAccount")}
          </button>
        )}
      </div>

      {showEmail &&
        (giving === null ? (
          <div>
            <button type="button" onClick={() => { setGiveError(null); setGiving(attendee.assigned_email ?? ""); }} className={ghostButton} data-testid={needsEmail ? "add-email" : "give-ticket"}>
              {needsEmail
                ? attendee.assigned_email ? text("changeEmail") : text("addEmail")
                : attendee.assigned_email ? text("giveTicketChange") : text("giveTicketAdd")}
            </button>
          </div>
        ) : (
          <form onSubmit={(event) => { void give(event); }} className="flex flex-col gap-2" data-testid="give-ticket-form">
            <label className="text-sm font-medium" htmlFor="give-ticket-email">
              {needsEmail ? text("addEmailHint") : text("giveTicketHint")}
            </label>
            <input
              id="give-ticket-email"
              type="email"
              inputMode="email"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              value={giving}
              onChange={(e) => { setGiving(e.target.value); }}
              className={inputClass}
            />
            {giveError !== null && <ErrorNotice error={giveError} className="text-sm text-red-700" />}
            <div className="flex items-center gap-2">
              <button type="submit" disabled={busy} className={primaryButton}>
                {text("save")}
              </button>
              <button type="button" onClick={() => { setGiving(null); }} className={ghostButton}>
                {text("cancel")}
              </button>
            </div>
          </form>
        ))}

      <div>
        <h3 className="text-sm font-semibold">{text("wristband")}</h3>
        {attendee.wristband_id ? (
          <p className="mt-1 flex items-center gap-2 font-mono text-base" data-testid="detail-wristband">
            {attached === attendee.wristband_id && <Check className="h-4 w-4 text-green-700" aria-hidden="true" />}
            {attendee.wristband_id}
            {attached === attendee.wristband_id && <span className="font-sans text-sm text-green-800">{text("wristbandAttached")}</span>}
          </p>
        ) : (
          <p className="mt-1 text-sm text-muted-foreground">{text("noWristband")}</p>
        )}
        {!scanning ? (
          <button
            type="button"
            onClick={() => {
              setError(null);
              setScanning(true);
            }}
            className={`${replacing ? ghostButton : primaryButton} mt-2`}
          >
            <QrCode className="h-4 w-4" aria-hidden="true" /> {replacing ? text("replaceWristband") : text("attachWristband")}
          </button>
        ) : (
          <div className="mt-2 flex flex-col gap-3">
            {replacing && (
              <fieldset className="flex flex-col gap-1">
                <legend className="text-sm font-medium">{text("replaceWhy")}</legend>
                {REASONS.map(([id, key]) => (
                  <label key={id} className="flex items-center gap-2 text-base">
                    <input
                      type="radio"
                      name="replace-reason"
                      value={id}
                      checked={reason === id}
                      onChange={() => {
                        setReason(id);
                      }}
                    />
                    {text(key)}
                  </label>
                ))}
                <p className="text-sm text-muted-foreground">{text("replaceBlocksNote")}</p>
              </fieldset>
            )}
            <p className="text-sm font-medium">{text("scanForPerson", { name: attendee.name })}</p>
            <QrScannerView
              onScan={(raw) => {
                void assign(raw);
              }}
              paused={busy}
              className="aspect-[4/5] w-full"
            />
            <form onSubmit={submitManual} className="flex gap-2">
              <input
                value={manual}
                onChange={(e) => {
                  setManual(e.target.value);
                }}
                placeholder={text("manualPlaceholder")}
                aria-label={text("wristbandCode")}
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                className={inputClass}
              />
              <button type="submit" className={primaryButton} disabled={busy || !manual.trim()}>
                {text("attach")}
              </button>
            </form>
            <button
              type="button"
              onClick={() => {
                setScanning(false);
              }}
              className={ghostButton}
            >
              {text("cancel")}
            </button>
          </div>
        )}
        {mismatch && (
          <div className="mt-2 rounded-xl border border-amber-400 bg-amber-50 p-3 text-amber-900" role="alert" data-testid="kind-mismatch">
            <p className="font-semibold">{text("bandForKind", { kind: mismatch.kind })}</p>
            <p className="text-sm">{text("kindMismatch", { name: attendee.name, kinds: kinds.join(", ") })}</p>
            <div className="mt-2 flex gap-2">
              <button type="button" className={primaryButton} disabled={busy} onClick={() => { void assign(mismatch.id, true); }}>
                {text("attachAnyway")}
              </button>
              <button type="button" className={ghostButton} onClick={() => { setMismatch(null); }}>
                {text("cancel")}
              </button>
            </div>
          </div>
        )}
        {error !== null && <ErrorNotice error={error} className="mt-2 text-sm text-red-700" />}
      </div>

      {points && attendee.ref !== undefined && (
        <div>
          <h3 className="mb-1 text-sm font-semibold">{text("pointsTitle")}</h3>
          <PointsControl api={api} attendeeId={attendee.id} awards={points.byPerson.get(attendee.id) ?? []} onChanged={points.reload} />
        </div>
      )}

      <div>
        <h3 className="text-sm font-semibold">{text("tickets")}</h3>
        {tickets.length === 0 && !attendee.ticket_id && <p className="mt-1 text-sm text-muted-foreground">{text("noTickets")}</p>}
        {tickets.length === 0 && attendee.ticket_id && <p className="mt-1 text-sm">{text("ticketNumber", { ticket: attendee.ticket_id })}</p>}
        <ul className="mt-1 flex flex-col gap-1" aria-label={text("tickets")}>
          {tickets.map((t) => (
            <li key={t.id} className={`text-sm ${t.status === "void" ? "text-muted-foreground line-through" : ""}`}>
              <span className="font-medium">{t.ticket_type ?? text("ticketNumber", { ticket: t.external_id })}</span>
              {" · "}
              <span className="font-mono">{t.external_id}</span>
              {t.status === "void" && <span className="no-underline"> · {text("ticketVoid")}</span>}
              {t.status === "valid" && t.missing_since && <span className="text-amber-800"> · {text("ticketMissing")}</span>}
            </li>
          ))}
        </ul>
      </div>

      {canUnlink && (
        <div>
          <button type="button" onClick={() => { setPreview(true); }} className={ghostButton} data-testid="preview-profile">
            <Eye className="h-4 w-4" aria-hidden="true" /> {text("previewProfile")}
          </button>
          {preview && (
            <>
              {/* A full phone-screen preview of the public profile, even when it is still private. */}
              <PublicProfileCard
                fullScreen
                onBack={() => { setPreview(false); }}
                backLabel={text("back")}
                name={attendee.name}
                instagram={attendee.instagram}
                team={findTeam(teams, attendee.team)}
                teamName={attendee.team}
                photoUrl={attendee.photo_url ?? artist?.photo}
                bio={attendee.bio}
                website={artistLink ? artistLink.linkUrl : attendee.website}
                linkImage={artistLink ? artistLink.linkImage : attendee.link_image_url}
              />
              {!attendee.profile_public && (
                <p className="fixed inset-x-0 top-0 z-[60] bg-black/70 px-4 py-2 text-center text-xs text-white" data-testid="preview-private-note">
                  {text("previewPrivateNote")}
                </p>
              )}
            </>
          )}
        </div>
      )}

      {onEdit && (
        <button type="button" onClick={onEdit} className={ghostButton}>
          {text("editDetails")}
        </button>
      )}
    </section>
  );
}
