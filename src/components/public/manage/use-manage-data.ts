/**
 * @file use-manage-data.ts
 * @description The data behind the signed-in `/manage` screen, built for slow internet at
 * the door (lib/public/manage-sync.ts keeps the copy and the queue):
 *
 * - It opens with the last list this organizer downloaded on the phone, then reloads it
 *   whole on open and every few minutes.
 * - Every few seconds it asks only for the people and tickets changed since the newest
 *   change it has (and the blocked bands, and new awards), so a wristband attached on
 *   another phone, and with it a ticket that was used, shows here within seconds, and so
 *   does a ticket list imported in the editor (its codes scan at once).
 * - Wristbands and points given here go into a queue and show at once; the queue is sent
 *   in order, retried while there is no connection, and a change the project refuses (a
 *   band someone else took meanwhile) is listed as a failure to look at.
 *
 * The screens keep calling `api.assignWristband` / `awardPoints` / `deletePointsAward`: the
 * returned `api` routes those three through the queue (same errors for a blocked or taken
 * band, found in the list) and passes everything else to the project. Export-safe.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { OrganizerApiError, PAGE_SIZE, POINTS_AWARD_MAX, type Attendee, type OrganizerApi, type Ticket, type WristbandReplaceReason } from "@/lib/public/organizer-api";
import {
  applyPending,
  isRetryable,
  latestChange,
  loadOutbox,
  loadSnapshot,
  localAssignError,
  mergeAttendees,
  mergeTickets,
  newOpId,
  replaceAttendees,
  saveOutbox,
  saveSnapshot,
  type ManageData,
  type ManageDeviceStore,
  type PendingOp,
} from "@/lib/public/manage-sync";

/** The whole list again (people added or removed elsewhere, a new import, undone awards). */
const FULL_RELOAD_MS = 3 * 60_000;
/** The people changed since the last answer: a used ticket reaches every phone this fast. */
const CHANGES_MS = 10_000;
/** A queue waiting for the connection is tried again this often (and when the phone is back online). */
const RETRY_MS = 5_000;
/** "Changed since" starts this much before the newest change seen: a save that started earlier and finished later is not missed. */
const CHANGES_OVERLAP_MS = 60_000;

/** A queued change the project refused, with the person's name, to show until dismissed. */
export interface SyncFailure {
  op: PendingOp;
  error: unknown;
  name: string;
}

export interface ManageDevice {
  store: ManageDeviceStore;
  /** The backend's URL: one copy per festival project. */
  key: string;
}

let tempSeq = 0;
/** A negative id for an award not saved yet (saved awards have positive ids). */
const tempAwardId = () => -(Date.now() * 100 + (tempSeq++ % 100));

export function useManageData(api: OrganizerApi, email: string, device: ManageDevice) {
  const { store, key } = device;
  const [snapshot] = useState(() => loadSnapshot(store, key, email));
  const [base, setBase] = useState<ManageData | null>(snapshot?.data ?? null);
  const [syncedAt, setSyncedAt] = useState<string | null>(snapshot?.savedAt ?? null);
  const [ops, setOps] = useState<PendingOp[]>(() => loadOutbox(store, key));
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [offline, setOffline] = useState(false);
  const [failures, setFailures] = useState<SyncFailure[]>([]);

  const baseRef = useRef(base);
  const opsRef = useRef(ops);
  const busy = useRef({ full: false, changes: false, flush: false });
  // False once the screen is gone (signed out): an answer arriving later writes nothing to the phone.
  const alive = useRef(true);
  // Rows the queued api returned before the project saved them: never written into `base`.
  const optimistic = useRef(new WeakSet<Attendee>());

  const shown = useMemo(() => (base ? applyPending(base, ops) : null), [base, ops]);
  const shownRef = useRef(shown);
  shownRef.current = shown;

  const commit = useCallback(
    (next: ManageData) => {
      if (!alive.current) return;
      baseRef.current = next;
      setBase(next);
      const at = new Date().toISOString();
      setSyncedAt(at);
      saveSnapshot(store, key, email, next, at);
    },
    [store, key, email],
  );

  const setQueue = useCallback(
    (next: PendingOp[]) => {
      if (!alive.current) return;
      opsRef.current = next;
      setOps(next);
      saveOutbox(store, key, next);
    },
    [store, key],
  );

  const reload = useCallback(async () => {
    if (busy.current.full) return;
    busy.current.full = true;
    setLoading(true);
    setLoadError(null);
    try {
      const [role, attendees, codes, tickets, blocks] = await Promise.all([
        api.myRole().catch(() => "door" as const),
        api.listAttendees(),
        api.listCodes().catch(() => []),
        api.listTickets(),
        api.listBlocks().catch(() => []),
      ]);
      const awards = role === "admin" ? await api.listPointsAwards().catch(() => baseRef.current?.awards ?? []) : [];
      commit({ role, attendees: replaceAttendees(baseRef.current?.attendees ?? [], attendees), codes, tickets, blocks, awards });
      setOffline(false);
    } catch (err) {
      // With a list already here, keep working from it and say it is not fresh.
      if (baseRef.current && isRetryable(err)) setOffline(true);
      else setLoadError(err);
    } finally {
      busy.current.full = false;
      setLoading(false);
    }
  }, [api, commit]);

  const pollChanges = useCallback(async () => {
    const data = baseRef.current;
    const latest = data ? latestChange(data.attendees) : null;
    if (!data || !latest || busy.current.changes || busy.current.full) return;
    busy.current.changes = true;
    try {
      const since = new Date(Date.parse(latest) - CHANGES_OVERLAP_MS).toISOString();
      // A list kept by an older build has tickets without `updated_at`: start from the people's.
      const ticketsSince = new Date(Date.parse(latestChange(data.tickets) ?? latest) - CHANGES_OVERLAP_MS).toISOString();
      const lastAward = data.awards.reduce((max, a) => Math.max(max, a.id), 0);
      const [changed, tickets, blocks, awards] = await Promise.all([
        api.listAttendeesChangedSince(since),
        api.listTicketsChangedSince(ticketsSince).catch(() => []),
        api.listBlocks().catch(() => data.blocks),
        data.role === "admin" ? api.listPointsAwardsAfter(lastAward).catch(() => []) : Promise.resolve([]),
      ]);
      setOffline(false);
      if (changed.length >= PAGE_SIZE) {
        busy.current.changes = false;
        await reload();
        return;
      }
      const current = baseRef.current ?? data;
      const known = new Set(current.awards.map((a) => a.id));
      const newAwards = awards.filter((a) => !known.has(a.id));
      const blocksChanged = JSON.stringify(blocks) !== JSON.stringify(current.blocks);
      // The overlap sends some tickets again: only new or changed ones count as a change.
      const ticketAt = new Map(current.tickets.map((t) => [t.id, t.updated_at]));
      const newTickets = tickets.filter((t) => ticketAt.get(t.id) !== t.updated_at);
      if (changed.length || newTickets.length || newAwards.length || blocksChanged) {
        commit({
          ...current,
          attendees: mergeAttendees(current.attendees, changed),
          tickets: mergeTickets(current.tickets, newTickets),
          blocks,
          awards: [...current.awards, ...newAwards],
        });
      } else {
        setSyncedAt(new Date().toISOString());
      }
    } catch (err) {
      if (isRetryable(err)) setOffline(true);
    } finally {
      busy.current.changes = false;
    }
  }, [api, commit, reload]);

  /** Send one queued change; the project's answer goes into the list. */
  const send = useCallback(
    async (op: PendingOp) => {
      if (op.kind === "assign") {
        const row = await api.assignWristband(op.attendeeId, op.wristbandId, {
          ...(op.replaceReason ? { replaceReason: op.replaceReason } : {}),
          ...(op.move ? { move: true } : {}),
        });
        const current = baseRef.current;
        // The change itself (a moved band, a blocked old band), then the project's row.
        if (current) commit(((d) => ({ ...d, attendees: mergeAttendees(d.attendees, [row]) }))(applyPending(current, [op])));
      } else if (op.kind === "award") {
        const lastAward = (baseRef.current?.awards ?? []).reduce((max, a) => Math.max(max, a.id), 0);
        await api.awardPoints(op.attendeeId, op.points, op.reason ?? undefined, op.id);
        // The saved award (its id is the project's, for Undo); a failure here sends it again, counted once (schema 20).
        const fresh = await api.listPointsAwardsAfter(lastAward);
        const current = baseRef.current;
        if (current) {
          const known = new Set(current.awards.map((a) => a.id));
          commit({ ...current, awards: [...current.awards, ...fresh.filter((a) => !known.has(a.id))] });
        }
      } else {
        await api.deletePointsAward(op.awardId);
        const current = baseRef.current;
        if (current) commit({ ...current, awards: current.awards.filter((a) => a.id !== op.awardId) });
      }
    },
    [api, commit],
  );

  const flush = useCallback(async () => {
    if (busy.current.flush) return;
    busy.current.flush = true;
    let sent = false;
    try {
      for (;;) {
        const op = opsRef.current[0];
        if (!op || !api.session || !alive.current) break;
        try {
          await send(op);
          sent = true;
          setOffline(false);
        } catch (err) {
          if (isRetryable(err)) {
            setOffline(true);
            break;
          }
          const name = shownRef.current?.attendees.find((a) => a.id === ("attendeeId" in op ? op.attendeeId : ""))?.name ?? "";
          setFailures((list) => [...list, { op, error: err, name }]);
        }
        setQueue(opsRef.current.filter((o) => o.id !== op.id));
      }
    } finally {
      busy.current.flush = false;
    }
    // What else changed meanwhile (a band moved off someone, another phone's work).
    if (sent) void pollChanges();
  }, [api, send, setQueue, pollChanges]);

  const enqueue = useCallback(
    (op: PendingOp) => {
      setQueue([...opsRef.current, op]);
      void flush();
    },
    [setQueue, flush],
  );

  useEffect(() => {
    alive.current = true;
    void reload().then(() => flush());
    const changes = setInterval(() => {
      void pollChanges();
    }, CHANGES_MS);
    const full = setInterval(() => {
      void reload();
    }, FULL_RELOAD_MS);
    const retry = setInterval(() => {
      if (opsRef.current.length) void flush();
    }, RETRY_MS);
    const wake = () => {
      void flush();
      void pollChanges();
    };
    const visible = () => {
      if (document.visibilityState === "visible") wake();
    };
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("online", wake);
    return () => {
      alive.current = false;
      clearInterval(changes);
      clearInterval(full);
      clearInterval(retry);
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener("online", wake);
    };
  }, [reload, pollChanges, flush]);

  /** The project's api with wristbands and points going through the queue. */
  const queuedApi = useMemo<OrganizerApi>(
    () =>
      Object.assign(Object.create(api) as OrganizerApi, {
        async assignWristband(attendeeId: string, wristbandId: string, options: { replaceReason?: WristbandReplaceReason; move?: boolean } = {}): Promise<Attendee> {
          const data = shownRef.current;
          const person = data?.attendees.find((a) => a.id === attendeeId);
          // Someone not in the list yet (just added): straight to the project.
          if (!data || !person) return api.assignWristband(attendeeId, wristbandId, options);
          const refused = localAssignError(data, attendeeId, wristbandId, options.move);
          if (refused) throw refused;
          const op: PendingOp = { id: newOpId(), kind: "assign", at: new Date().toISOString(), attendeeId, wristbandId, ...options };
          const row = applyPending(data, [op]).attendees.find((a) => a.id === attendeeId) ?? person;
          optimistic.current.add(row);
          enqueue(op);
          return row;
        },
        awardPoints(attendeeId: string, points: number, reason?: string): Promise<number> {
          if (!Number.isInteger(points) || points === 0 || Math.abs(points) > POINTS_AWARD_MAX) {
            return Promise.reject(new OrganizerApiError("invalid", 400, "Not a points award.", "", "bad_points", { max: String(POINTS_AWARD_MAX) }));
          }
          const op: PendingOp = { id: newOpId(), kind: "award", at: new Date().toISOString(), attendeeId, points, reason: reason?.trim() || null, tempId: tempAwardId() };
          const before = (shownRef.current?.awards ?? []).filter((a) => a.attendee_id === attendeeId).reduce((sum, a) => sum + a.points, 0);
          enqueue(op);
          return Promise.resolve(before + points);
        },
        deletePointsAward(id: number): Promise<void> {
          // An award still in the queue is simply not sent.
          if (id < 0) setQueue(opsRef.current.filter((o) => !(o.kind === "award" && o.tempId === id)));
          else enqueue({ id: newOpId(), kind: "unaward", at: new Date().toISOString(), awardId: id });
          return Promise.resolve();
        },
      }),
    [api, enqueue, setQueue],
  );

  /** A row the project returned (a new or edited person): into the list. Queued rows are already shown. */
  const upsert = useCallback(
    (row: Attendee) => {
      if (optimistic.current.has(row)) return;
      const current = baseRef.current;
      if (current) commit({ ...current, attendees: mergeAttendees(current.attendees, [row]) });
    },
    [commit],
  );
  /** A ticket added here (a pass given by hand) shows at once, before the next poll. */
  const upsertTicket = useCallback(
    (row: Ticket) => {
      const current = baseRef.current;
      if (current) commit({ ...current, tickets: mergeTickets(current.tickets, [row]) });
    },
    [commit],
  );
  const remove = useCallback(
    (id: string) => {
      const current = baseRef.current;
      if (current) commit({ ...current, attendees: current.attendees.filter((a) => a.id !== id) });
    },
    [commit],
  );

  return {
    data: shown,
    api: queuedApi,
    loading,
    loadError,
    /** When the list last matched the project. */
    syncedAt,
    /** The last attempt to reach the project failed (the queue waits, the list may be old). */
    offline,
    pending: ops.length,
    failures,
    dismissFailure: (op: PendingOp) => {
      setFailures((list) => list.filter((f) => f.op.id !== op.id));
    },
    reload,
    refreshAwards: pollChanges,
    upsert,
    upsertTicket,
    remove,
  };
}
