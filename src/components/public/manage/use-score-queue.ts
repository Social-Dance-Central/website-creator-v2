/**
 * @file use-score-queue.ts
 * @description The points scanner's queue (festival schema 21), built for slow internet in the
 * rooms like the door's (use-manage-data.ts): a scan is kept on the phone at once
 * (lib/public/manage-sync.ts `ScoreOp`, where the session is) and sent in order, retried while
 * there is no connection; its id is the award's `client_ref`, so a scan sent twice counts
 * once. The project decides (once per class, one room at a time, once per event) and its
 * answer replaces the "sending" line in the latest scans. Export-safe.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { OrganizerApi, ScoreAnswer } from "@/lib/public/organizer-api";
import { isRetryable, loadScoreOutbox, newOpId, saveScoreOutbox, type ScoreOp } from "@/lib/public/manage-sync";
import type { ManageDevice } from "./use-manage-data";

/** A queue waiting for the connection is tried again this often (and when the phone is back online). */
const RETRY_MS = 5_000;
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
  const busy = useRef(false);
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

  const flush = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      for (;;) {
        const op = opsRef.current[0];
        if (!op || !api.session || !alive.current) break;
        try {
          const answer = op.kind === "class" ? await api.scoreClass(op.code, op.cls, op.id) : await api.scoreEvent(op.code, op.eventId, op.id);
          setOffline(false);
          settle(op.id, { answer });
        } catch (err) {
          if (isRetryable(err)) {
            setOffline(true);
            break;
          }
          settle(op.id, { error: err });
        }
        setQueue(opsRef.current.filter((o) => o.id !== op.id));
      }
    } finally {
      busy.current = false;
    }
  }, [api, settle, setQueue]);

  useEffect(() => {
    alive.current = true;
    void flush();
    const retry = setInterval(() => {
      if (opsRef.current.length) void flush();
    }, RETRY_MS);
    const wake = () => {
      void flush();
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
      void flush();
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
