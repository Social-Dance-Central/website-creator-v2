/**
 * @file ScanResult.tsx
 * @description The result sheet of a scan on `/manage`: not a wristband code,
 * a wristband that is already attached (names the wearer), one just attached,
 * or a new one that asks who is wearing it (`ScanAttach`). Export-safe.
 */
import { Check, X } from "lucide-react";
import type { Attendee, OrganizerApi } from "@/lib/public/organizer-api";
import { ScanAttach } from "./ScanAttach";
import { useManageText } from "./manage-ui";

export type ScanState =
  | { kind: "idle" }
  | { kind: "unknown"; text: string }
  | { kind: "attached"; id: string; attendee: Attendee }
  | { kind: "new"; id: string }
  | { kind: "done"; id: string; attendee: Attendee };

export function ScanResult({
  scan,
  unregistered,
  attendees,
  api,
  onSaved,
  onClose,
}: {
  scan: Exclude<ScanState, { kind: "idle" }>;
  /** A valid code that isn't in any generated batch (possibly copied or from another event). */
  unregistered: boolean;
  attendees: Attendee[];
  api: OrganizerApi;
  onSaved: (row: Attendee, id: string) => void;
  onClose: () => void;
}) {
  const text = useManageText();
  const tone =
    scan.kind === "attached" || scan.kind === "done" ? "border-green-500 bg-green-50 text-green-900" : scan.kind === "unknown" ? "border-amber-400 bg-amber-50 text-amber-900" : "border-border bg-card text-card-foreground";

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
          {(scan.kind === "attached" || scan.kind === "done") && (
            <>
              <p className="flex items-center gap-2 text-lg font-bold">
                <Check className="h-5 w-5" aria-hidden="true" /> {scan.attendee.name}
              </p>
              <p className="mt-1 text-sm opacity-80">
                {scan.kind === "done" ? text("wristbandAttached") : text("wristbandAlreadyAttached")} · {scan.id}
                {scan.attendee.ticket_id ? ` · ${text("ticketNumber", { ticket: scan.attendee.ticket_id })}` : ""}
              </p>
            </>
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
      {scan.kind === "new" && (
        <ScanAttach
          wristbandId={scan.id}
          attendees={attendees}
          api={api}
          onSaved={(row) => {
            onSaved(row, scan.id);
          }}
        />
      )}
    </section>
  );
}
