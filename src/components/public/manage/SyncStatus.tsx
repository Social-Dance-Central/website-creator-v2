/**
 * @file SyncStatus.tsx
 * @description One line under the `/manage` tabs saying how fresh the list is and what is
 * waiting to be sent (use-manage-data), and a red card per queued change the project
 * refused (a band someone else took meanwhile), each dismissed by hand. Export-safe.
 */
import { X } from "lucide-react";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { ErrorNotice } from "./ErrorNotice";
import { timeOf, useManageText } from "./manage-ui";
import type { SyncFailure } from "./use-manage-data";

export function SyncStatus({
  sync,
}: {
  sync: { syncedAt: string | null; offline: boolean; pending: number; failures: readonly SyncFailure[]; dismissFailure: (op: SyncFailure["op"]) => void };
}) {
  const text = useManageText();
  const lang = usePublicLanguageCode();
  const { syncedAt, offline, pending, failures, dismissFailure } = sync;
  const time = timeOf(syncedAt, lang);
  const line =
    pending > 0
      ? text(offline ? "syncWaiting" : "syncSending", { n: pending })
      : offline && time
        ? text("syncStale", { time })
        : time
          ? text("syncedAt", { time })
          : "";

  return (
    <>
      {line && (
        <p className={`mb-3 text-sm ${offline ? "font-semibold text-amber-800" : "text-muted-foreground"}`} role="status" data-testid="sync-status">
          {line}
        </p>
      )}
      {failures.map(({ op, error, name }) => (
        <div key={op.id} className="mb-3 rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800" data-testid="sync-failure">
          <div className="flex items-start justify-between gap-2">
            <p className="font-semibold">
              {op.kind === "assign"
                ? text("failedAssign", { id: op.wristbandId, name })
                : op.kind === "award"
                  ? text("failedAward", { points: op.points, name })
                  : text("failedUnaward")}
            </p>
            <button
              type="button"
              className="rounded-full p-1"
              aria-label={text("close")}
              onClick={() => {
                dismissFailure(op);
              }}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <ErrorNotice error={error} className="mt-1" />
        </div>
      ))}
    </>
  );
}
