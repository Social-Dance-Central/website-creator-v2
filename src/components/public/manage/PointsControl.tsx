/**
 * @file PointsControl.tsx
 * @description A person's personal points on `/manage` (festival schema 16): the total, quick
 * awards (+1, +5, +10, −1) with an optional reason, and — in full mode — the latest awards
 * with Undo (deleting the award). Compact mode (the scan result) shows the total and the
 * quick awards only, so a judge scans a wristband and taps. Only the person sees their total
 * in the app; it is never on the public profile. Export-safe.
 */
import { useState } from "react";
import { Undo2 } from "lucide-react";
import type { OrganizerApi, PointsAward } from "@/lib/public/organizer-api";
import { ErrorNotice } from "./ErrorNotice";
import { ghostButton, inputClass, useManageText } from "./manage-ui";

const QUICK = [1, 5, 10, -1] as const;

export function PointsControl({
  api,
  attendeeId,
  awards,
  onChanged,
  compact = false,
}: {
  api: OrganizerApi;
  attendeeId: string;
  awards: readonly PointsAward[];
  /** Reload the awards after a change (the new award's id is the project's). */
  onChanged: () => void;
  compact?: boolean;
}) {
  const text = useManageText();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [total, setTotal] = useState<number | null>(null);
  const shown = total ?? awards.reduce((sum, a) => sum + a.points, 0);

  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await task();
      onChanged();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div data-testid="points-control">
      <div className="flex items-center gap-3">
        <p className="min-w-0 flex-1">
          <span className="text-2xl font-black" data-testid="points-total">{shown}</span>{" "}
          <span className="text-sm text-muted-foreground">{text("points")}</span>
        </p>
        <div className="flex gap-1.5">
          {QUICK.map((n) => (
            <button
              key={n}
              type="button"
              disabled={busy}
              onClick={() => {
                void run(async () => {
                  setTotal(await api.awardPoints(attendeeId, n, reason));
                  setReason("");
                });
              }}
              className={`${ghostButton} min-w-12 px-3`}
              aria-label={text(n > 0 ? "pointsAdd" : "pointsTake", { count: Math.abs(n) })}
            >
              {n > 0 ? `+${String(n)}` : `−${String(-n)}`}
            </button>
          ))}
        </div>
      </div>
      {!compact && (
        <>
          <input
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
            }}
            maxLength={120}
            placeholder={text("pointsReason")}
            aria-label={text("pointsReason")}
            className={`${inputClass} mt-2`}
          />
          {awards.length > 0 && (
            <ul className="mt-2 flex flex-col gap-1" aria-label={text("pointsRecent")}>
              {[...awards].reverse().slice(0, 5).map((a) => (
                <li key={a.id} className="flex items-center gap-2 text-sm">
                  <span className={`w-12 font-semibold ${a.points < 0 ? "text-red-700" : ""}`}>{a.points > 0 ? `+${String(a.points)}` : `−${String(-a.points)}`}</span>
                  <span className="min-w-0 flex-1 truncate text-muted-foreground">{a.reason ?? ""}</span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      void run(async () => {
                        await api.deletePointsAward(a.id);
                        setTotal(null);
                      });
                    }}
                    className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-sm"
                    aria-label={text("pointsUndo")}
                  >
                    <Undo2 className="h-4 w-4" aria-hidden="true" /> {text("pointsUndo")}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {error !== null && <ErrorNotice error={error} className="mt-2 text-sm text-red-700" />}
    </div>
  );
}
