/**
 * @file Workspace.tsx
 * @description The signed-in part of `/manage`: loads the attendee list (and
 * the generated wristband codes) once and shares it between the Scan and
 * Attendees tabs, keeping it in step with every save. Export-safe.
 */
import { useCallback, useEffect, useState } from "react";
import { ScanLine, Users } from "lucide-react";
import type { Attendee, OrganizerApi, OrganizerSession } from "@/lib/public/organizer-api";
import { AttendeesPanel } from "./AttendeesPanel";
import { ScanPanel } from "./ScanPanel";
import { describe } from "./manage-ui";

type Tab = "scan" | "attendees";

/** Signed-in: the attendee list (loaded once) shared by the Scan and Attendees tabs. */
export function Workspace({ api, session }: { api: OrganizerApi; session: OrganizerSession }) {
  const [tab, setTab] = useState<Tab>("scan");
  const [attendees, setAttendees] = useState<Attendee[] | null>(null);
  // Codes generated in the editor's Notifications tab (schema 4). Empty when none
  // were generated, or on a project without the registry: then nothing is flagged.
  const [registered, setRegistered] = useState<ReadonlySet<string>>(new Set());
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const reload = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [list, codes] = await Promise.all([api.listAttendees(), api.listCodes().catch(() => [])]);
      setAttendees(list);
      setRegistered(new Set(codes.map((c) => c.id)));
    } catch (err) {
      setLoadError(describe(err));
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const upsert = useCallback((row: Attendee) => {
    setAttendees((list) => {
      const next = (list ?? []).filter((a) => a.id !== row.id);
      next.push(row);
      next.sort((a, b) => a.name.localeCompare(b.name));
      return next;
    });
  }, []);
  const remove = useCallback((id: string) => {
    setAttendees((list) => (list ?? []).filter((a) => a.id !== id));
  }, []);

  return (
    <>
      <nav className="mb-4 grid grid-cols-2 gap-2 rounded-full border border-border p-1" aria-label="Manage sections">
        {(
          [
            ["scan", "Scan", ScanLine],
            ["attendees", "Attendees", Users],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setTab(id);
            }}
            aria-current={tab === id ? "page" : undefined}
            className={`inline-flex items-center justify-center gap-2 rounded-full px-3 py-2 text-sm font-semibold ${tab === id ? "bg-primary text-primary-foreground" : ""}`}
          >
            <Icon className="h-4 w-4" aria-hidden="true" /> {label}
            {id === "attendees" && attendees && <span className="text-xs opacity-80">({attendees.length})</span>}
          </button>
        ))}
      </nav>
      {loadError && (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => {
              void reload();
            }}
            className="font-semibold underline"
          >
            Retry
          </button>
        </div>
      )}
      {attendees && attendees.length === 0 && !loading && !loadError && (
        <p className="mb-4 rounded-xl border border-border bg-card px-3 py-2 text-sm text-muted-foreground">
          No attendees yet. If you expected some, check that {session.email} is listed as an organizer.
        </p>
      )}
      {tab === "scan" ? (
        <ScanPanel api={api} attendees={attendees ?? []} registered={registered} onSaved={upsert} />
      ) : (
        <AttendeesPanel
          api={api}
          attendees={attendees}
          loading={loading}
          onReload={() => {
            void reload();
          }}
          onSaved={upsert}
          onRemoved={remove}
        />
      )}
    </>
  );
}
