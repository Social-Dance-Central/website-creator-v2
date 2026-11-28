/**
 * @file ScanPanel.tsx
 * @description The Scan tab of `/manage`: the camera (started from a tap), a
 * manual wristband-code field and the result sheet. A scan resolves locally
 * against the loaded attendee list (and the blocked bands), so it is instant at
 * the door. A pass QR from the attendee app (`PASS:<desk code>`, or the desk code
 * typed) opens that person, ready to attach their wristband; so does a ticket code
 * (a Ticket Tailor QR holds just the code), unless that ticket is cancelled. Someone who
 * already wears a wristband is flagged first (the pass or ticket was used), with a button
 * to open them anyway. Export-safe.
 */
import { useCallback, useRef, useState, type SyntheticEvent } from "react";
import { QrCode } from "lucide-react";
import type { Attendee, OrganizerApi, WristbandBlock } from "@/lib/public/organizer-api";
import { parseWristbandScan } from "@/lib/public/wristband-id";
import { parsePassScan, PASS_QR_PREFIX } from "@/lib/public/pass-qr";
import { AttendeeDetail } from "./AttendeeDetail";
import { QrScannerView } from "./QrScannerView";
import { ScanResult, type ScanState } from "./ScanResult";
import { findByTicketCode, inputClass, primaryButton, useManageText, type BandKinds, type PointsData, type TicketsByAttendee } from "./manage-ui";

export function ScanPanel({
  api,
  attendees,
  tickets,
  registered,
  blocks,
  bandKinds,
  sharedEmails,
  points,
  canCreate = true,
  onSaved,
}: {
  api: OrganizerApi;
  attendees: Attendee[];
  tickets: TicketsByAttendee;
  registered: ReadonlySet<string>;
  /** Bands reported lost, damaged or voided (schema 14). */
  blocks: ReadonlyMap<string, WristbandBlock>;
  /** The pass each printed code is for (schema 15). */
  bandKinds: BandKinds;
  /** Ticket emails on more than one ticket: the door may give such a ticket to a friend's email. */
  sharedEmails?: ReadonlySet<string>;
  points?: PointsData;
  /** Admins may add a new attendee straight from a scan, and unlink an app account; staff may not. */
  canCreate?: boolean;
  onSaved: (row: Attendee) => void;
}) {
  const text = useManageText();
  const [camera, setCamera] = useState(false);
  const [scan, setScan] = useState<ScanState>({ kind: "idle" });
  const [manual, setManual] = useState("");
  const attendeesRef = useRef(attendees);
  attendeesRef.current = attendees;
  const blocksRef = useRef(blocks);
  blocksRef.current = blocks;
  const ticketsRef = useRef(tickets);
  ticketsRef.current = tickets;

  // A pass or ticket of someone who already wears a band was used: say so before opening them.
  const entry = (person: Attendee): ScanState => (person.wristband_id ? { kind: "alreadyIn", attendee: person } : { kind: "person", attendee: person });

  const resolve = useCallback((raw: string, typed = false) => {
    // A pass QR, or (typed) a bare desk code: open the person.
    const ref = parsePassScan(raw) ?? (typed ? parsePassScan(PASS_QR_PREFIX + raw) : null);
    const person = ref ? attendeesRef.current.find((a) => a.ref === ref) : undefined;
    if (person) {
      setScan(entry(person));
      return;
    }
    // A ticket code (a Ticket Tailor QR, or typed): open the holder. Typed, a 7-character
    // ticket code also reads as a desk code, so "no one has that pass" waits for the tickets.
    const holder = findByTicketCode(raw, attendeesRef.current, ticketsRef.current);
    if (holder) {
      setScan(holder.cancelled ? { kind: "cancelledTicket", code: holder.code, attendee: holder.attendee } : entry(holder.attendee));
      return;
    }
    if (ref) {
      setScan({ kind: "noPass", ref });
      return;
    }
    const parsed = parseWristbandScan(raw);
    if (!parsed) {
      setScan({ kind: "unknown", text: raw });
      return;
    }
    const wearer = attendeesRef.current.find((a) => a.wristband_id === parsed.id);
    const block = blocksRef.current.get(parsed.id);
    setScan(wearer ? { kind: "attached", id: parsed.id, attendee: wearer } : block ? { kind: "blocked", id: parsed.id, block } : { kind: "new", id: parsed.id });
  }, []);

  const submitManual = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (manual.trim()) resolve(manual, true);
  };

  const close = () => {
    setScan({ kind: "idle" });
    setManual("");
  };

  if (scan.kind === "person") {
    // The live row (a band attached here updates the list).
    const person = attendees.find((a) => a.id === scan.attendee.id) ?? scan.attendee;
    return (
      <AttendeeDetail
        api={api}
        attendee={person}
        tickets={tickets.get(person.id) ?? []}
        bandKinds={bandKinds}
        points={points}
        onSaved={onSaved}
        canUnlink={canCreate}
        sharedEmails={sharedEmails}
        onBack={close}
      />
    );
  }

  const sheetOpen = scan.kind !== "idle";

  return (
    <div className="flex flex-col gap-4">
      {camera ? (
        // While a result sheet is open the camera is paused, so shrink its frozen frame to a strip
        // — the sheet then stays on screen instead of being pushed below the camera and the fold.
        <QrScannerView onScan={resolve} paused={sheetOpen} className={sheetOpen ? "h-40 w-full" : "aspect-[4/5] w-full"} />
      ) : (
        <button
          type="button"
          onClick={() => {
            setCamera(true);
          }}
          className="flex aspect-[4/5] w-full flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-border bg-card text-card-foreground"
        >
          <QrCode className="h-12 w-12" aria-hidden="true" />
          <span className="text-base font-semibold">{text("startCamera")}</span>
          <span className="px-6 text-center text-sm text-muted-foreground">{text("pointAtQr")}</span>
        </button>
      )}
      {sheetOpen && (
        <ScanResult
          scan={scan}
          unregistered={scan.kind === "new" && registered.size > 0 && !registered.has(scan.id)}
          attendees={attendees}
          tickets={tickets}
          bandKinds={bandKinds}
          points={points}
          canCreate={canCreate}
          api={api}
          onSaved={(row, id) => {
            onSaved(row);
            setScan({ kind: "done", id, attendee: row });
          }}
          onOpen={(person) => {
            setScan({ kind: "person", attendee: person });
          }}
          onClose={close}
        />
      )}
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
        <button type="submit" className={primaryButton} disabled={!manual.trim()}>
          {text("lookUp")}
        </button>
      </form>
    </div>
  );
}
