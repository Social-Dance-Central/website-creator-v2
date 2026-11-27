/**
 * @file Workspace.tsx
 * @description The signed-in part of `/manage`, by role (festival schema 21; kept on the phone
 * with the session, asked again on open):
 *
 * - Score: only the points scanner (ScorePanel); no list is loaded.
 * - Door (schema 16's staff): the attendee list, their tickets, the generated wristband codes
 *   and the blocked bands (use-manage-data: kept on the phone, refreshed on its own,
 *   wristbands queued for slow internet), shared between the Scan and Attendees tabs, with
 *   the sync status under the tabs: scan, look people up, attach wristbands, give a friend's
 *   ticket to their email (schema 23: one email on several tickets, no app account yet); no
 *   adding, editing, points or team.
 * - Door + Score (schema 29): the door's screens plus a Points tab with the score scanner
 *   (no special events, no settings): a volunteer who works the entrance and the rooms.
 * - Admin: everything, plus the Points tab (the scanner with special events and the points
 *   settings) and the Team tab, and "View as" Door, Score or Door + Score, so an admin can
 *   work a room or the door without full access on screen (an older project has no roles: admin).
 *
 * Export-safe.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { BarChart3, Megaphone, ScanLine, ShieldCheck, Trophy, Users } from "lucide-react";
import { loadManageChoice, saveManageChoice } from "@/lib/public/manage-sync";
import { organizerRoleOf, type OrganizerApi, type OrganizerRole, type OrganizerSession, type PointsAward, type Ticket, type WristbandBlock } from "@/lib/public/organizer-api";
import { scheduleFromSections } from "@/lib/public/schedule";
import type { Page } from "@/types";
import { AnnouncementsPanel } from "./AnnouncementsPanel";
import { TeamPanel } from "./TeamPanel";
import { AttendeesPanel } from "./AttendeesPanel";
import { ErrorNotice } from "./ErrorNotice";
import { ManageArtistsContext, ManageTeamsContext } from "./PersonPass";
import { ScanPanel } from "./ScanPanel";
import { ScorePanel } from "./ScorePanel";
import { StatsPanel } from "./StatsPanel";
import { SyncStatus } from "./SyncStatus";
import { sharedTicketEmails, useManageText } from "./manage-ui";
import { useManageData, type ManageDevice } from "./use-manage-data";

type Tab = "scan" | "attendees" | "stats" | "points" | "team" | "announce";

/** Tabs only an admin sees (Points also door + score); a door view falls back to Scan. */
const ADMIN_TABS: ReadonlySet<Tab> = new Set(["stats", "points", "team", "announce"]);

interface WorkspaceProps {
  api: OrganizerApi;
  session: OrganizerSession;
  device: ManageDevice;
  page: Partial<Page>;
}

const ROLE_TEXT = { admin: "roleAdmin", door: "roleDoor", score: "roleScore", door_score: "roleDoorScore" } as const;
const VIEW_ROLES = ["admin", "door", "score", "door_score"] as const;

/** This organizer's role: the one kept on the phone at once, then the project's answer. Undefined until known. */
function useTeamRole(api: OrganizerApi, email: string, device: ManageDevice) {
  const { store, key } = device;
  const [role, setRole] = useState<OrganizerRole | null | undefined>(() => {
    const kept = loadManageChoice(store, key, "role") as { email?: unknown; role?: unknown } | null;
    return kept?.email === email ? (kept.role === null ? null : (organizerRoleOf(kept.role) ?? undefined)) : undefined;
  });
  const [error, setError] = useState<unknown>(null);
  const load = useCallback(async () => {
    setError(null);
    try {
      const answer = await api.myRole();
      setRole(answer);
      saveManageChoice(store, key, "role", { email, role: answer });
    } catch (err) {
      setError(err);
    }
  }, [api, store, key, email]);
  useEffect(() => {
    void load();
  }, [load]);
  return { role, error, retry: load };
}

/** Signed-in: the screens of this organizer's role (admins choose which one they see). */
export function Workspace({ api, session, device, page }: WorkspaceProps) {
  const text = useManageText();
  const { role, error, retry } = useTeamRole(api, session.email, device);
  const [view, setView] = useState<OrganizerRole>(() => organizerRoleOf(loadManageChoice(device.store, device.key, "view")) ?? "admin");

  if (role === undefined) {
    return error === null ? (
      <p className="text-sm text-muted-foreground">{text("loading")}</p>
    ) : (
      <ErrorNotice
        error={error}
        className="rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700"
        action={
          <button type="button" onClick={() => { void retry(); }} className="font-semibold underline">
            {text("retry")}
          </button>
        }
      />
    );
  }

  // Not on the team (null) gets the door's screens, which say so.
  const shown: OrganizerRole = role === "admin" ? view : (role ?? "door");
  return (
    <>
      {role === "admin" && (
        <div className="mb-4 flex flex-wrap items-center justify-end gap-x-2 gap-y-1" data-testid="view-as">
          <span className="text-xs font-medium text-muted-foreground">{text("viewAs")}</span>
          <div className="inline-grid grid-cols-4 gap-0.5 rounded-full border border-border p-0.5" role="group" aria-label={text("viewAs")}>
            {VIEW_ROLES.map((r) => (
              <button
                key={r}
                type="button"
                aria-pressed={view === r}
                onClick={() => {
                  setView(r);
                  saveManageChoice(device.store, device.key, "view", r);
                }}
                className={`rounded-full px-2.5 py-1 text-xs font-semibold ${view === r ? "bg-foreground text-background" : "text-muted-foreground"}`}
              >
                {text(ROLE_TEXT[r])}
              </button>
            ))}
          </div>
          {view !== "admin" && <p className="w-full text-right text-xs text-muted-foreground">{text("viewAsHint", { role: text(ROLE_TEXT[view]) })}</p>}
        </div>
      )}
      {shown === "score" ? (
        <ScorePanel api={api} page={page} device={device} admin={false} />
      ) : (
        <ListWorkspace api={api} session={session} device={device} page={page} isAdmin={shown === "admin"} canScore={shown === "door_score"} />
      )}
    </>
  );
}

/**
 * Door, door + score and admin: the attendee list (kept on the phone and in step, see use-manage-data)
 * shared by the Scan and Attendees tabs. `canScore` (door + score) adds the Points tab's score scanner.
 */
function ListWorkspace({ api: projectApi, session, device, page, isAdmin, canScore = false }: WorkspaceProps & { isAdmin: boolean; canScore?: boolean }) {
  const text = useManageText();
  const [chosenTab, setTab] = useState<Tab>("scan");
  // Viewing as door, the admin tabs are gone (door + score keeps Points).
  const tab: Tab = !isAdmin && ADMIN_TABS.has(chosenTab) && !(canScore && chosenTab === "points") ? "scan" : chosenTab;
  const sync = useManageData(projectApi, session.email, device);
  const { data, api, loading, loadError, reload, upsert, upsertTicket, remove } = sync;
  const attendees = data?.attendees ?? null;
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
  // Schema 23: one email on several tickets (a buyer's friends' passes): the door may give such a ticket to the friend's email.
  const sharedEmails = useMemo(() => sharedTicketEmails(data?.tickets ?? []), [data?.tickets]);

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
  // The festival's teams (house colours) and artists (photos) from the page's schedule, for the
  // person's team and — on an artist's profile preview — the same photo as the schedule/poster.
  const schedule = useMemo(() => scheduleFromSections(page.sections, { teams: true, mySchedule: false }), [page.sections]);

  return (
    <ManageArtistsContext.Provider value={schedule.artists}>
    <ManageTeamsContext.Provider value={schedule.teams}>
      <nav className={`mb-4 grid gap-1 border border-border p-1 ${isAdmin ? "grid-cols-3 rounded-2xl" : canScore ? "grid-cols-3 rounded-full" : "grid-cols-2 rounded-full"}`} aria-label={text("sections")}>
        {(
          [
            ["scan", text("tabScan"), ScanLine],
            ["attendees", text("tabAttendees"), Users],
            ...(isAdmin
              ? ([["stats", text("tabStats"), BarChart3], ["points", text("tabPoints"), Trophy], ["announce", text("tabAnnounce"), Megaphone], ["team", text("tabTeam"), ShieldCheck]] as const)
              : canScore
                ? ([["points", text("tabPoints"), Trophy]] as const)
                : []),
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setTab(id);
            }}
            aria-current={tab === id ? "page" : undefined}
            className={`inline-flex min-w-0 items-center justify-center gap-1.5 rounded-full px-2 py-2 text-sm font-semibold ${tab === id ? "bg-primary text-primary-foreground" : ""}`}
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" /> <span className="truncate">{label}</span>
            {id === "attendees" && attendees && !isAdmin && !canScore && <span className="text-xs opacity-80">({attendees.length})</span>}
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
      {tab === "team" ? (
        <TeamPanel api={api} me={session.email} />
      ) : tab === "announce" ? (
        <AnnouncementsPanel api={projectApi} teams={schedule.teams} />
      ) : tab === "stats" ? (
        <StatsPanel attendees={attendees} tickets={tickets} api={projectApi} />
      ) : tab === "points" ? (
        <ScorePanel api={projectApi} page={page} device={device} admin={isAdmin} />
      ) : tab === "scan" ? (
        <ScanPanel api={api} attendees={attendees ?? []} tickets={tickets} registered={registered} blocks={blocks} bandKinds={bandKinds} sharedEmails={sharedEmails} points={isAdmin ? points : undefined} canCreate={isAdmin} onSaved={upsert} />
      ) : (
        <AttendeesPanel
          api={api}
          attendees={attendees}
          tickets={tickets}
          bandKinds={bandKinds}
          sharedEmails={sharedEmails}
          points={isAdmin ? points : undefined}
          isAdmin={isAdmin}
          loading={loading}
          onReload={() => {
            void reload();
          }}
          onSaved={upsert}
          onTicketSaved={upsertTicket}
          onRemoved={remove}
        />
      )}
    </ManageTeamsContext.Provider>
    </ManageArtistsContext.Provider>
  );
}
