/**
 * @file AttendeeForm.tsx
 * @description The add / edit form of one attendee on `/manage`: name, email, team (one of the
 * teams already in the list, schema 15), dance role, Instagram and organizer notes. Adding
 * someone picks a pass (a `manual` ticket, schema 15): Battle or Full pass takes the Ticket
 * Tailor code the person gives at the door, while Full pass Artist / Quest Dancer generates its
 * own id (ARTIST-/QUESTDANCER- + desk code) and marks the ticket type so the door reads
 * "Artist · Full pass". The wristband is scanned later, so its field is editing-only, as is the
 * legacy ticket id. Schema 18+ shows the email the buyer gave the ticket to: admins change or
 * clear it (`organizer_set_assigned_email()`, schema 19). The profile's public flag is shown
 * read-only: only the attendee can change it. Export-safe.
 */
import { useState, type SyntheticEvent } from "react";
import { OrganizerApiError, type Attendee, type OrganizerApi, type Ticket } from "@/lib/public/organizer-api";
import { parseWristbandScan } from "@/lib/public/wristband-id";
import { ErrorNotice } from "./ErrorNotice";
import { autoPassTicketId, ghostButton, inputClass, personTicketCategory, primaryButton, selectClass, useManageText, type PassChoice } from "./manage-ui";

export function AttendeeForm({
  api,
  attendee,
  tickets = [],
  teams = [],
  passes = [],
  onDone,
  onTicketSaved,
  onRemoved,
}: {
  api: OrganizerApi;
  attendee?: Attendee;
  /** The person's tickets: an Artist among them unlocks the public-profile link fields (schema 26). */
  tickets?: readonly Ticket[];
  /** The teams already in the list (schema 15); empty on an older project or before an import. */
  teams?: readonly string[];
  /** The passes to choose from when adding (passChoices); empty = no pass field (a project before schema 15). */
  passes?: readonly PassChoice[];
  onDone: (row: Attendee | null) => void;
  /** The pass ticket made for someone just added. */
  onTicketSaved?: (row: Ticket) => void;
  onRemoved?: (id: string) => void;
}) {
  const text = useManageText();
  const [name, setName] = useState(attendee?.name ?? "");
  const [email, setEmail] = useState(attendee?.email ?? "");
  const [ticket, setTicket] = useState(attendee?.ticket_id ?? "");
  const [wristband, setWristband] = useState(attendee?.wristband_id ?? "");
  const [instagram, setInstagram] = useState(attendee?.instagram ?? "");
  const [website, setWebsite] = useState(attendee?.website ?? "");
  const [linkImage, setLinkImage] = useState(attendee?.link_image_url ?? "");
  const [notes, setNotes] = useState(attendee?.notes ?? "");
  const [team, setTeam] = useState(attendee?.team ?? "");
  const [role, setRole] = useState(attendee?.dance_role ?? "");
  const [givenTo, setGivenTo] = useState(attendee?.assigned_email ?? "");
  const [pass, setPass] = useState("");
  // The link-box fields are an override for an Artist or Quest Dancer ticket, and only on a project
  // with the column (schema 26: the row has the key). Artists normally get their link box from the
  // Schedule → Artists config, which takes precedence, so for them these are a rarely-used override;
  // Quest Dancers are not scheduled artists, so these fields are their way to get one. The box opens
  // the website; both are set here.
  const linkCategory = personTicketCategory(tickets);
  const canHaveLinks = linkCategory === "artist" || linkCategory === "quest";
  const hasLinks = canHaveLinks && (attendee ? attendee.link_image_url !== undefined : true);
  // The pass is chosen when adding only; later it is the person's ticket.
  const adding = !attendee;
  const hasPass = adding && passes.length > 0;
  // The chosen pass; a role pass (Artist/Quest Dancer) auto-generates its ticket id, a plain pass
  // (someone paying at the door) takes the Ticket Tailor code the admin types after the pass.
  const chosenPass = passes.find((p) => p.label === pass) ?? null;
  const roleAuto = Boolean(chosenPass?.autoIdPrefix);
  // Only on a project with the column (schema 18: the row has the key).
  const hasGivenTo = attendee?.assigned_email !== undefined;
  // The team field only on a project with the column (schema 15: the row has the key).
  const hasTeam = attendee ? attendee.team !== undefined : teams.length > 0;
  const teamChoices = [...new Set([...teams, ...(attendee?.team ? [attendee.team] : [])])];
  // The dance role is one of three choices (schema 15 stores the free text, kept compatible with
  // danceRoleBucket: "Leader" → leader, "Follower" → follower, "Role Rotation" → rotation). An older
  // free-text value that matches none of them is kept as an extra option so editing someone never
  // silently overwrites it.
  const roleOptions = [
    { value: "Leader", label: text("roleLeader") },
    { value: "Follower", label: text("roleFollower") },
    { value: "Role Rotation", label: text("roleRotation") },
  ];
  const extraRole = role && !roleOptions.some((o) => o.value === role) ? role : null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const save = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const band = wristband.trim() ? parseWristbandScan(wristband)?.id : null;
    if (wristband.trim() && !band) {
      setError(new OrganizerApiError("invalid", 400, "Not a wristband id.", "", "bad_wristband"));
      setBusy(false);
      return;
    }
    // Never profile_public: profiles are private unless the attendee makes theirs public.
    const input = {
      name, email, ticket_id: ticket, wristband_id: band ?? null, instagram, notes,
      ...(hasTeam ? { team, dance_role: role } : {}),
      ...(hasLinks ? { website, link_image_url: linkImage } : {}),
    };
    try {
      if (!attendee) {
        const created = await api.createAttendee(input);
        if (hasPass && chosenPass) {
          // A role pass gets an auto id (ARTIST-/QUESTDANCER- + desk code); a plain door pass takes the
          // typed Ticket Tailor code, else the person's desk code.
          const externalId = chosenPass.autoIdPrefix
            ? autoPassTicketId(chosenPass.autoIdPrefix, created.ref || created.id)
            : ticket.trim() || created.ref || created.id;
          try {
            onTicketSaved?.(await api.addManualTicket(created.id, { externalId, passKind: chosenPass.passKind, ticketType: chosenPass.ticketType, holderName: name }));
          } catch (err) {
            // No person without the pass that was asked for: take them out again, so Add can be retried.
            await api.deleteAttendee(created.id).catch(() => undefined);
            throw err;
          }
        }
        onDone(created);
        return;
      }
      let row = await api.updateAttendee(attendee.id, input);
      if (hasGivenTo && givenTo.trim().toLowerCase() !== (attendee.assigned_email ?? "")) row = await api.setAssignedEmail(attendee.id, givenTo);
      onDone(row);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!attendee || !onRemoved) return;
    if (!window.confirm(text("confirmDelete", { name: attendee.name }))) return;
    setBusy(true);
    setError(null);
    try {
      await api.deleteAttendee(attendee.id);
      onRemoved(attendee.id);
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  };

  const field = (id: string, label: string, value: string, set: (v: string) => void, extra: Record<string, unknown> = {}) => (
    <label className="block text-sm font-medium" htmlFor={id}>
      {label}
      <input
        id={id}
        value={value}
        onChange={(e) => {
          set(e.target.value);
        }}
        className={`${inputClass} mt-1 font-normal`}
        {...extra}
      />
    </label>
  );

  return (
    <form
      onSubmit={(event) => {
        void save(event);
      }}
      className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 text-card-foreground"
    >
      <h2 className="text-lg font-semibold">{attendee ? text("editAttendee") : text("newAttendee")}</h2>
      {field("att-name", text("name"), name, setName, { required: true, autoComplete: "off" })}
      {/* Editing: the legacy ticket id stays right under the name. Adding: the pass comes first and the
          ticket id follows it (a role pass generates its own, a door pass takes the Ticket Tailor code). */}
      {!adding && field("att-ticket", text("ticketId"), ticket, setTicket, { autoComplete: "off" })}
      {hasPass && (
        <label className="block text-sm font-medium" htmlFor="att-pass">
          {text("pass")}
          <select
            id="att-pass"
            value={pass}
            onChange={(e) => {
              setPass(e.target.value);
            }}
            className={`${selectClass} mt-1 font-normal`}
          >
            <option value="">{text("noPass")}</option>
            {passes.map((choice) => (
              <option key={choice.label} value={choice.label}>
                {choice.label}
              </option>
            ))}
          </select>
        </label>
      )}
      {adding &&
        (roleAuto
          ? <p className="-mt-1 text-xs text-muted-foreground">{text("ticketAutoGenerated")}</p>
          : field("att-ticket", text("ticketIdOptional"), ticket, setTicket, { autoComplete: "off", placeholder: text("ticketTailorPlaceholder") }))}
      {field("att-email", text("email"), email, setEmail, { type: "email", inputMode: "email", autoComplete: "off" })}
      {/* The wristband is scanned later at the door, not entered when adding someone. */}
      {!adding && field("att-wristband", text("wristbandCode"), wristband, setWristband, { autoCapitalize: "characters", autoCorrect: "off", spellCheck: false })}
      {hasTeam && (
        <label className="block text-sm font-medium" htmlFor="att-team">
          {text("team")}
          <select
            id="att-team"
            value={team}
            onChange={(e) => {
              setTeam(e.target.value);
            }}
            className={`${selectClass} mt-1 font-normal`}
          >
            <option value="">{text("noTeam")}</option>
            {teamChoices.map((choice) => (
              <option key={choice} value={choice}>
                {choice}
              </option>
            ))}
          </select>
        </label>
      )}
      {hasTeam && (
        <label className="block text-sm font-medium" htmlFor="att-role">
          {text("danceRole")}
          <select
            id="att-role"
            value={role}
            onChange={(e) => {
              setRole(e.target.value);
            }}
            className={`${selectClass} mt-1 font-normal`}
          >
            <option value="">{text("noRole")}</option>
            {roleOptions.map((choice) => (
              <option key={choice.value} value={choice.value}>
                {choice.label}
              </option>
            ))}
            {extraRole && <option value={extraRole}>{extraRole}</option>}
          </select>
        </label>
      )}
      {hasGivenTo && field("att-given-to", text("givenToField"), givenTo, setGivenTo, { type: "email", inputMode: "email", autoComplete: "off" })}
      {field("att-instagram", text("instagram"), instagram, setInstagram, { autoCapitalize: "none", autoCorrect: "off", placeholder: text("instagramPlaceholder") })}
      {hasLinks && (
        <>
          {field("att-website", text("artistWebsite"), website, setWebsite, { type: "url", inputMode: "url", autoCapitalize: "none", autoCorrect: "off", spellCheck: false, placeholder: text("artistWebsitePlaceholder") })}
          {field("att-link-image", text("artistLinkImage"), linkImage, setLinkImage, { type: "url", inputMode: "url", autoCapitalize: "none", autoCorrect: "off", spellCheck: false, placeholder: text("artistLinkImagePlaceholder") })}
          <p className="-mt-1 text-xs text-muted-foreground">{text("artistLinkHint")}</p>
        </>
      )}
      {field("att-notes", text("notes"), notes, setNotes)}
      <p className="text-sm" data-testid="att-profile-status">
        {attendee?.profile_public ? text("profilePublic") : text("profilePrivate")}
      </p>
      {error !== null && <ErrorNotice error={error} className="text-sm text-red-700" />}
      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" disabled={busy || !name.trim()} className={primaryButton}>
          {attendee ? text("save") : text("add")}
        </button>
        <button
          type="button"
          onClick={() => {
            onDone(null);
          }}
          className={ghostButton}
        >
          {text("cancel")}
        </button>
        {attendee && onRemoved && (
          <button
            type="button"
            onClick={() => {
              void remove();
            }}
            disabled={busy}
            className={`${ghostButton} ml-auto text-red-700`}
          >
            {text("delete")}
          </button>
        )}
      </div>
    </form>
  );
}
