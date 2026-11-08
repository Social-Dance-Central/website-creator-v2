/**
 * @file use-score-queue.ts
 * @description The points scanner's queue (festival schema 21), built for slow internet in the
 * rooms like the door's (use-manage-data.ts): a scan is kept on the phone at once
 * (lib/public/manage-sync.ts `ScoreOp`, where the session is) and sent at once, several at a
 * time (a room scans many people a minute; oldest first), retried while there is no
 * connection; its id is the award's `client_ref`, so a scan sent twice counts
 * once, and its scan time goes with it (a class gives points only around its start, schema
 * 22). The project decides (once per class, one room at a time, once per event) and its
 * answer replaces the "sending" line in the latest scans. Export-safe.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { OrganizerApi, ScoreAnswer } from "@/lib/public/organizer-api";
import { isRetryable, loadScoreOutbox, newOpId, saveScoreOutbox, type ScoreOp } from "@/lib/public/manage-sync";
import type { ManageDevice } from "./use-manage-data";

/** A queue waiting for the connection is tried again this often (and when the phone is back online). */
const RETRY_MS = 5_000;
/** Scans sent at the same time: a burst at the door of a room goes out without waiting in line. */
const IN_FLIGHT_MAX = 4;
/** Latest scans shown under the scanner. */
const RECENT_MAX = 30;

/** One scan as the screen shows it: still sending, answered, or refused for good. */
export interface ScoreEntry {
  op: ScoreOp;
  answer?: ScoreAnswer;
  error?: unknown;
}

/** A scan before it has an id and a time. */
export type ScoreScan = { kind: "class"; code: string; cls: Extract<ScoreOp, { kind: "class" }>["cls"] } | { kind: "event"; code: string; eventId: string; eventName: string };

export function useScoreQueue(api: OrganizerApi, device: ManageDevice) {
  const { store, key } = device;
  const [ops, setOps] = useState<ScoreOp[]>(() => loadScoreOutbox(store, key));
  const opsRef = useRef(ops);
  const [entries, setEntries] = useState<ScoreEntry[]>(() => [...ops].reverse().map((op) => ({ op })));
  const [offline, setOffline] = useState(false);
  const alive = useRef(true);

  const setQueue = useCallback(
    (next: ScoreOp[]) => {
      if (!alive.current) return;
      opsRef.current = next;
      setOps(next);
      saveScoreOutbox(store, key, next);
    },
    [store, key],
  );

  const settle = useCallback((id: string, result: Omit<ScoreEntry, "op">) => {
    setEntries((list) => list.map((e) => (e.op.id === id ? { ...e, ...result } : e)));
  }, []);

  // Scans being sent now (by id).
  const inFlight = useRef(new Set<string>());

  /** Send the oldest scans not on their way yet, up to IN_FLIGHT_MAX at a time; each one done makes room for the next. */
  const flush = useCallback(() => {
    for (;;) {
      if (!api.session || !alive.current || inFlight.current.size >= IN_FLIGHT_MAX) return;
      const op = opsRef.current.find((o) => !inFlight.current.has(o.id));
      if (!op) return;
      inFlight.current.add(op.id);
      void (async () => {
        let retry = false;
        try {
          const answer = op.kind === "class" ? await api.scoreClass(op.code, op.cls, op.id, op.at) : await api.scoreEvent(op.code, op.eventId, op.id);
          setOffline(false);
          settle(op.id, { answer });
        } catch (err) {
          retry = isRetryable(err);
          if (retry) setOffline(true);
          else settle(op.id, { error: err });
        } finally {
          inFlight.current.delete(op.id);
        }
        // A scan that may work later stays (the retry timer or the connection coming back sends it again).
        if (retry) return;
        setQueue(opsRef.current.filter((o) => o.id !== op.id));
        flush();
      })();
    }
  }, [api, settle, setQueue]);

  useEffect(() => {
    alive.current = true;
    flush();
    const retry = setInterval(() => {
      if (opsRef.current.length) flush();
    }, RETRY_MS);
    const wake = () => {
      flush();
    };
    const visible = () => {
      if (document.visibilityState === "visible") wake();
    };
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("online", wake);
    return () => {
      alive.current = false;
      clearInterval(retry);
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener("online", wake);
    };
  }, [flush]);

  /** Keep a scan and send it; the newest scan is first in `entries`. */
  const scan = useCallback(
    (input: ScoreScan) => {
      const op: ScoreOp = { ...input, id: newOpId(), at: new Date().toISOString() };
      setEntries((list) => [{ op }, ...list].slice(0, RECENT_MAX));
      setQueue([...opsRef.current, op]);
      flush();
    },
    [setQueue, flush],
  );

  return {
    /** Latest scans, newest first. */
    entries,
    /** Scans kept on the phone, not sent yet. */
    pending: ops.length,
    /** The last attempt to reach the project failed (the queue waits). */
    offline,
    scan,
  };
}
