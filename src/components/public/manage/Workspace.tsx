/**
 * @file Workspace.tsx
 * @description The signed-in part of `/manage`: loads the attendee list, their
 * tickets, the generated wristband codes and the blocked bands once and shares
 * them between the Scan and Attendees tabs, keeping the list in step with every
 * save. Admins see everything and a Team tab; staff (schema 16) only scan, look people up
 * and attach wristbands: no adding, editing, points or team. Export-safe.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { ScanLine, ShieldCheck, Users } from "lucide-react";
import type { Attendee, OrganizerApi, OrganizerRole, OrganizerSession, PointsAward, Ticket, WristbandBlock } from "@/lib/public/organizer-api";
import { TeamPanel } from "./TeamPanel";
import { AttendeesPanel } from "./AttendeesPanel";
import { ErrorNotice } from "./ErrorNotice";
import { ScanPanel } from "./ScanPanel";
import { useManageText } from "./manage-ui";

type Tab = "scan" | "attendees" | "team";

/** Signed-in: the attendee list (loaded once) shared by the Scan and Attendees tabs. */
export function Workspace({ api, session }: { api: OrganizerApi; session: OrganizerSession }) {
  const text = useManageText();
  const [tab, setTab] = useState<Tab>("scan");
  const [attendees, setAttendees] = useState<Attendee[] | null>(null);
  // Codes generated in the editor's Notifications tab (schema 4). Empty when none
  // were generated, or on a project without the registry: then nothing is flagged.
  const [registered, setRegistered] = useState<ReadonlySet<string>>(new Set());
  // Schema 15: the pass each printed code is for (unlabelled codes are absent).
  const [bandKinds, setBandKinds] = useState<ReadonlyMap<string, string>>(new Map());
  // Schema 16: personal points awards (empty on an older project).
  const [awards, setAwards] = useState<PointsAward[]>([]);
  // Schema 16: admin or staff (an older project has no roles: admin).
  const [role, setRole] = useState<OrganizerRole | null>(null);
  const isAdmin = role === "admin";
  // Schema 14: tickets per person and the bands that may not be attached (empty on an older project).
  const [ticketList, setTicketList] = useState<Ticket[]>([]);
  const [blocks, setBlocks] = useState<ReadonlyMap<string, WristbandBlock>>(new Map());
  const [loadError, setLoadError] = useState<unknown>(null);
  const [loading, setLoading] = useState(false);

  const reload = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [myRole, list, codes, ticketRows, blockRows] = await Promise.all([
        api.myRole().catch(() => "staff" as const),
        api.listAttendees(),
        api.listCodes().catch(() => []),
        api.listTickets(),
        api.listBlocks().catch(() => []),
      ]);
      setRole(myRole);
      setAttendees(list);
      setRegistered(new Set(codes.map((c) => c.id)));
      setBandKinds(new Map(codes.flatMap((c) => (c.pass_kind ? [[c.id, c.pass_kind] as const] : []))));
      setAwards(myRole === "admin" ? await api.listPointsAwards().catch(() => []) : []);
      setTicketList(ticketRows);
      setBlocks(new Map(blockRows.map((b) => [b.wristband_id, b])));
    } catch (err) {
      setLoadError(err);
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const tickets = useMemo(() => {
    const byPerson = new Map<string, Ticket[]>();
    for (const t of ticketList) {
      const list = byPerson.get(t.attendee_id);
      if (list) list.push(t);
      else byPerson.set(t.attendee_id, [t]);
    }
    return byPerson;
  }, [ticketList]);

  const reloadAwards = useCallback(() => {
    void api.listPointsAwards().then(setAwards, () => undefined);
  }, [api]);
  const points = useMemo(() => {
    const byPerson = new Map<string, PointsAward[]>();
    for (const a of awards) {
      const list = byPerson.get(a.attendee_id);
      if (list) list.push(a);
      else byPerson.set(a.attendee_id, [a]);
    }
    return { byPerson, reload: reloadAwards };
  }, [awards, reloadAwards]);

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
