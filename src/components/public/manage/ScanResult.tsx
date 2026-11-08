/**
 * @file ScanResult.tsx
 * @description The result sheet of a scan on `/manage`: not a wristband code,
 * a wristband that is already attached (names the wearer), one just attached,
 * a blocked one (reported lost or damaged: don't let it in), a new one that
 * asks who is wearing it (`ScanAttach`), a pass QR no one on the list has
 * (a known pass opens the person in ScanPanel), a cancelled ticket, or a pass or ticket
 * of someone already in (wears a band; open them anyway). Export-safe.
 */
import { Ban, Check, X } from "lucide-react";
import type { Attendee, OrganizerApi, WristbandBlock } from "@/lib/public/organizer-api";
import type { ManageStringKey } from "@/lib/public/manage-strings";
import { ScanAttach } from "./ScanAttach";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { formatRef, ghostButton, passKindsOf, timeOf, useManageText, type BandKinds, type PointsData, type TicketsByAttendee } from "./manage-ui";
import { PointsControl } from "./PointsControl";

const BLOCK_KEY: Record<WristbandBlock["reason"], ManageStringKey> = { lost: "blockedLost", damaged: "blockedDamaged", void: "blockedVoid" };

export type ScanState =
  | { kind: "idle" }
  | { kind: "unknown"; text: string }
  | { kind: "noPass"; ref: string }
  | { kind: "cancelledTicket"; code: string; attendee: Attendee }
  | { kind: "alreadyIn"; attendee: Attendee }
  | { kind: "person"; attendee: Attendee }
  | { kind: "attached"; id: string; attendee: Attendee }
  | { kind: "new"; id: string }
  | { kind: "blocked"; id: string; block: WristbandBlock }
  | { kind: "done"; id: string; attendee: Attendee };

export function ScanResult({
  scan,
  unregistered,
  attendees,
  tickets,
  bandKinds,
  points,
  canCreate = true,
  api,
  onSaved,
  onOpen,
  onClose,
}: {
  scan: Exclude<ScanState, { kind: "idle" | "person" }>;
  /** A valid code that isn't in any generated batch (possibly copied or from another event). */
  unregistered: boolean;
  attendees: Attendee[];
  tickets: TicketsByAttendee;
  bandKinds: BandKinds;
  points?: PointsData;
  canCreate?: boolean;
  api: OrganizerApi;
  onSaved: (row: Attendee, id: string) => void;
  /** Open the person (after "already in"). */
  onOpen: (attendee: Attendee) => void;
  onClose: () => void;
}) {
  const text = useManageText();
  const lang = usePublicLanguageCode();
  const tone =
    scan.kind === "attached" || scan.kind === "done"
      ? "border-green-500 bg-green-50 text-green-900"
      : scan.kind === "blocked" || scan.kind === "cancelledTicket" || scan.kind === "alreadyIn"
        ? "border-red-500 bg-red-50 text-red-900"
        : scan.kind === "unknown" || scan.kind === "noPass"
          ? "border-amber-400 bg-amber-50 text-amber-900"
          : "border-border bg-card text-card-foreground";

  return (
    <section className={`rounded-2xl border p-4 ${tone}`} aria-live="polite" data-testid="scan-result">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {scan.kind === "unknown" && (
            <>
              <p className="font-semibold">{text("notWristband")}</p>
              <p className="mt-1 break-all text-sm opacity-80">{scan.text}</p>
            </>
          )}
          {scan.kind === "noPass" && <p className="font-semibold">{text("passNotFound", { ref: formatRef(scan.ref) })}</p>}
          {(scan.kind === "attached" || scan.kind === "done") && (
            <>
              <p className="flex items-center gap-2 text-lg font-bold">
                <Check className="h-5 w-5" aria-hidden="true" /> {scan.attendee.name}
              </p>
              <p className="mt-1 text-sm opacity-80">
                {scan.kind === "done" ? text("wristbandAttached") : text("wristbandAlreadyAttached")} · {scan.id}
                {scan.attendee.ref ? ` · ${text("personCode", { ref: formatRef(scan.attendee.ref) })}` : ""}
                {scan.attendee.ticket_id ? ` · ${text("ticketNumber", { ticket: scan.attendee.ticket_id })}` : ""}
              </p>
              {(() => {
                // Which pass (and so which areas) the wearer has, and their team (schema 15).
                const kinds = passKindsOf(tickets.get(scan.attendee.id) ?? []);
                const team = scan.attendee.team;
                return kinds.length > 0 || team ? (
                  <p className="mt-1 text-base font-semibold" data-testid="scan-pass">
                    {[kinds.join(", "), team && text("teamName", { team })].filter(Boolean).join(" · ")}
                  </p>
                ) : null;
              })()}
            </>
          )}
          {scan.kind === "blocked" && (
            <div role="alert">
              <p className="flex items-center gap-2 text-lg font-bold">
                <Ban className="h-5 w-5" aria-hidden="true" /> {text("blockedWristband", { id: scan.id })}
              </p>
              <p className="mt-1 text-sm">
                {text(BLOCK_KEY[scan.block.reason])}
                {scan.block.attendee_name ? ` · ${text("blockedWasWornBy", { name: scan.block.attendee_name })}` : ""}
              </p>
              <p className="mt-1 text-sm font-semibold">{text("blockedUseAnother")}</p>
            </div>
          )}
          {scan.kind === "cancelledTicket" && (
            <div role="alert">
              <p className="flex items-center gap-2 text-lg font-bold">
                <Ban className="h-5 w-5" aria-hidden="true" /> {text("ticketCancelled", { ticket: scan.code })}
              </p>
              <p className="mt-1 text-sm">{scan.attendee.name}</p>
            </div>
          )}
          {scan.kind === "alreadyIn" && (
            <div role="alert">
              <p className="flex items-center gap-2 text-lg font-bold">
                <Ban className="h-5 w-5" aria-hidden="true" /> {text("alreadyIn", { name: scan.attendee.name })}
              </p>
              <p className="mt-1 text-sm">
                {text("alreadyInBand", { id: scan.attendee.wristband_id ?? "", time: timeOf(scan.attendee.wristband_attached_at ?? scan.attendee.checked_in_at, lang) })}
              </p>
              <button
                type="button"
                className={`${ghostButton} mt-3 border-current`}
                onClick={() => {
                  onOpen(scan.attendee);
                }}
              >
                {text("openPerson", { name: scan.attendee.name })}
              </button>
            </div>
          )}
          {scan.kind === "new" && (
            <>
              <p className="font-semibold">{text("newWristband", { id: scan.id })}</p>
              {unregistered && (
                <p className="mt-1 rounded-lg bg-amber-100 px-2 py-1 text-sm text-amber-900" role="alert">
                  {text("unregisteredWarning")}
                </p>
              )}
              <p className="mt-1 text-sm text-muted-foreground">{text("whoWearing")}</p>
            </>
          )}
        </div>
        <button type="button" onClick={onClose} className="rounded-full p-2" aria-label={text("close")}>
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
      {(scan.kind === "attached" || scan.kind === "done") && points && scan.attendee.ref !== undefined && (
        <div className="mt-3 border-t border-current/20 pt-3">
          <PointsControl api={api} attendeeId={scan.attendee.id} awards={points.byPerson.get(scan.attendee.id) ?? []} onChanged={points.reload} compact />
        </div>
      )}
      {scan.kind === "new" && (
        <ScanAttach
          wristbandId={scan.id}
          attendees={attendees}
          tickets={tickets}
          bandKind={bandKinds.get(scan.id) ?? null}
          canCreate={canCreate}
          api={api}
          onSaved={(row) => {
            onSaved(row, scan.id);
          }}
        />
      )}
    </section>
  );
}
