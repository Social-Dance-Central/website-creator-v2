/**
 * @file Workspace.tsx
 * @description The signed-in part of `/manage`: the attendee list, their tickets,
 * the generated wristband codes and the blocked bands (use-manage-data: kept on the
 * phone, refreshed on its own, wristbands and points queued for slow internet), shared
 * between the Scan and Attendees tabs, with the sync status under the tabs. Admins see everything and a Team tab; staff (schema 16) only scan, look people up
 * and attach wristbands: no adding, editing, points or team. Export-safe.
 */
import { useMemo, useState } from "react";
import { ScanLine, ShieldCheck, Users } from "lucide-react";
import type { OrganizerApi, OrganizerSession, PointsAward, Ticket, WristbandBlock } from "@/lib/public/organizer-api";
import { TeamPanel } from "./TeamPanel";
import { AttendeesPanel } from "./AttendeesPanel";
import { ErrorNotice } from "./ErrorNotice";
import { ScanPanel } from "./ScanPanel";
import { SyncStatus } from "./SyncStatus";
import { useManageText } from "./manage-ui";
import { useManageData, type ManageDevice } from "./use-manage-data";

type Tab = "scan" | "attendees" | "team";

/** Signed-in: the attendee list (kept on the phone and in step, see use-manage-data) shared by the Scan and Attendees tabs. */
export function Workspace({ api: projectApi, session, device }: { api: OrganizerApi; session: OrganizerSession; device: ManageDevice }) {
  const text = useManageText();
  const [tab, setTab] = useState<Tab>("scan");
  const sync = useManageData(projectApi, session.email, device);
  const { data, api, loading, loadError, reload, upsert, remove } = sync;
  const attendees = data?.attendees ?? null;
  // Schema 16: admin or staff (an older project has no roles: admin).
  const isAdmin = data?.role === "admin";
  // Codes generated in the editor's Notifications tab (schema 4). Empty when none
  // were generated, or on a project without the registry: then nothing is flagged.
  const registered = useMemo<ReadonlySet<string>>(() => new Set((data?.codes ?? []).map((c) => c.id)), [data?.codes]);
  // Schema 15: the pass each printed code is for (unlabelled codes are absent).
  const bandKinds = useMemo<ReadonlyMap<string, string>>(
    () => new Map((data?.codes ?? []).flatMap((c) => (c.pass_kind ? [[c.id, c.pass_kind] as const] : []))),
    [data?.codes],
  );
  // Schema 14: the bands that may not be attached (empty on an older project).
  const blocks = useMemo<ReadonlyMap<string, WristbandBlock>>(() => new Map((data?.blocks ?? []).map((b) => [b.wristband_id, b])), [data?.blocks]);

  const tickets = useMemo(() => {
    const byPerson = new Map<string, Ticket[]>();
    for (const t of data?.tickets ?? []) {
      const list = byPerson.get(t.attendee_id);
      if (list) list.push(t);
      else byPerson.set(t.attendee_id, [t]);
    }
    return byPerson;
  }, [data?.tickets]);

  const { refreshAwards } = sync;
  const points = useMemo(() => {
    const byPerson = new Map<string, PointsAward[]>();
    for (const a of data?.awards ?? []) {
      const list = byPerson.get(a.attendee_id);
      if (list) list.push(a);
      else byPerson.set(a.attendee_id, [a]);
    }
    return {
      byPerson,
      reload: () => {
        void refreshAwards();
      },
    };
  }, [data?.awards, refreshAwards]);

  return (
    <>
      <nav className={`mb-4 grid ${isAdmin ? "grid-cols-3" : "grid-cols-2"} gap-2 rounded-full border border-border p-1`} aria-label={text("sections")}>
        {(
          [
            ["scan", text("tabScan"), ScanLine],
            ["attendees", text("tabAttendees"), Users],
            ...(isAdmin ? ([["team", text("tabTeam"), ShieldCheck]] as const) : []),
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
      <SyncStatus sync={sync} />
      {loadError !== null && (
        <ErrorNotice
          error={loadError}
          className="mb-4 rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700"
          action={
            <button
              type="button"
              onClick={() => {
                void reload();
              }}
              className="font-semibold underline"
            >
              {text("retry")}
            </button>
          }
        />
      )}
      {attendees && attendees.length === 0 && !loading && loadError === null && (
        <p className="mb-4 rounded-xl border border-border bg-card px-3 py-2 text-sm text-muted-foreground">
          {text("noAttendeesYet", { email: session.email })}
        </p>
      )}
      {tab === "team" && isAdmin ? (
        <TeamPanel api={api} me={session.email} />
      ) : tab === "scan" ? (
        <ScanPanel api={api} attendees={attendees ?? []} tickets={tickets} registered={registered} blocks={blocks} bandKinds={bandKinds} points={isAdmin ? points : undefined} canCreate={isAdmin} onSaved={upsert} />
      ) : (
        <AttendeesPanel
          api={api}
          attendees={attendees}
          tickets={tickets}
          bandKinds={bandKinds}
          points={isAdmin ? points : undefined}
          isAdmin={isAdmin}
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
