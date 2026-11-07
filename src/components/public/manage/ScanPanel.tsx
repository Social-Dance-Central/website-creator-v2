/**
 * @file ScanPanel.tsx
 * @description The Scan tab of `/manage`: the camera (started from a tap), a
 * manual wristband-code field and the result sheet. A scan resolves locally
 * against the loaded attendee list (and the blocked bands), so it is instant at
 * the door. Export-safe.
 */
import { useCallback, useRef, useState, type SyntheticEvent } from "react";
import { QrCode } from "lucide-react";
import type { Attendee, OrganizerApi, WristbandBlock } from "@/lib/public/organizer-api";
import { parseWristbandScan } from "@/lib/public/wristband-id";
import { QrScannerView } from "./QrScannerView";
import { ScanResult, type ScanState } from "./ScanResult";
import { inputClass, primaryButton, useManageText, type BandKinds, type PointsData, type TicketsByAttendee } from "./manage-ui";

export function ScanPanel({
  api,
  attendees,
  tickets,
  registered,
  blocks,
  bandKinds,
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
  points?: PointsData;
  /** Admins may add a new attendee straight from a scan; staff may not. */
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

  const resolve = useCallback((raw: string) => {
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
    if (manual.trim()) resolve(manual);
  };

  const sheetOpen = scan.kind !== "idle";

  return (
    <div className="flex flex-col gap-4">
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
          onClose={() => {
            setScan({ kind: "idle" });
            setManual("");
          }}
        />
      )}
      {camera ? (
        <QrScannerView onScan={resolve} paused={sheetOpen} className="aspect-[4/5] w-full" />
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
