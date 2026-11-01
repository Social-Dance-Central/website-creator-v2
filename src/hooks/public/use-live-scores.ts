/**
 * @file use-live-scores.ts
 * @description Live team points for the app's home scoreboard (editor: Schedule
 * tab → Teams → "Publish scores"). Only active in an exported app whose index.html
 * set `window.__SDC_APP__.liveScores` — its server.js then proxies the scores JSON
 * at `/api/live-scores`; the editor preview and websites keep the baked points.
 * Polls every 15s while the app is visible and at once on every return to the
 * foreground. Scores older than the build (`builtAt`) are ignored, so a later full
 * publish is never undone by older live scores. The last accepted copy is kept in
 * localStorage for offline launches. Applied after mount so hydration matches the
 * prerendered HTML. Export-safe.
 */
import { useEffect, useMemo, useState } from "react";
import type { PublicScheduleTeam } from "@/lib/public/schedule";
import { readStorageString, writeStorageString } from "@/lib/storage";
import { timeoutSignal, type TimeoutSignal } from "@/lib/public/timeout-signal";

export interface LiveScores {
  /** Epoch ms of the "Publish scores" click. */
  updatedAt: number;
  /** Team id → points. */
  points: Record<string, number>;
}

/** What index.html bakes in for an installed app (server/worker/templates/scaffold.ts). */
interface AppRuntime {
  builtAt?: unknown;
  liveScores?: unknown;
}

export const LIVE_SCORES_STORAGE_KEY = "sdc:live-scores";
const POLL_MS = 15_000;
/** A poll that has not answered by then is abandoned so the next tick can run. */
const FETCH_TIMEOUT_MS = 10_000;

/** The scores JSON (`{ v, updatedAt, points }`), or null when it is not usable. */
export function parseLiveScores(value: unknown): LiveScores | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const updatedAt = typeof record.updatedAt === "string" ? Date.parse(record.updatedAt) : Number.NaN;
  if (!Number.isFinite(updatedAt) || !record.points || typeof record.points !== "object") return null;
  const points: Record<string, number> = {};
  for (const [id, n] of Object.entries(record.points as Record<string, unknown>)) {
    if (typeof n === "number" && Number.isFinite(n)) points[id] = n;
  }
  return { updatedAt, points };
}

/** `teams` with their live points; teams the scores don't mention keep theirs. */
export function applyLiveScores(
  teams: readonly PublicScheduleTeam[],
  live: LiveScores | null,
): readonly PublicScheduleTeam[] {
  if (!live) return teams;
  return teams.map((team) => {
    const points = live.points[team.id];
    return typeof points === "number" ? { ...team, points } : team;
  });
}

function appRuntime(): AppRuntime | null {
  const value = (window as { __SDC_APP__?: unknown }).__SDC_APP__;
  return value && typeof value === "object" ? (value as AppRuntime) : null;
}

function readStored(): LiveScores | null {
  try {
    const raw = readStorageString(LIVE_SCORES_STORAGE_KEY);
    return raw ? parseLiveScores(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export function useLiveTeams(teams: readonly PublicScheduleTeam[]): readonly PublicScheduleTeam[] {
  const [live, setLive] = useState<LiveScores | null>(null);

  useEffect(() => {
    const runtime = appRuntime();
    if (runtime?.liveScores !== true) return;
    const builtAt = typeof runtime.builtAt === "number" ? runtime.builtAt : 0;
    let latest = 0;
    let stopped = false;
    let inFlight = false;
    let controller: TimeoutSignal | null = null;

    const accept = (next: LiveScores | null, raw?: unknown) => {
      if (stopped || !next || next.updatedAt <= builtAt || next.updatedAt <= latest) return;
      latest = next.updatedAt;
      setLive(next);
      if (raw === undefined) return;
      // Storage unavailable: the scores still show for this visit.
      writeStorageString(LIVE_SCORES_STORAGE_KEY, JSON.stringify(raw));
    };

    const poll = () => {
      if (inFlight || document.visibilityState !== "visible") return;
      inFlight = true;
      // timeoutSignal (manual controller + timer, not AbortSignal.timeout/any: those need
      // iOS Safari 16.x/17.4+, and an installed app may run older). The timer also
      // covers a stalled body read.
      const own = timeoutSignal(FETCH_TIMEOUT_MS);
      controller = own;
      fetch("/api/live-scores", { cache: "no-store", signal: own.signal })
        .then((res) => (res.status === 200 ? (res.json() as Promise<unknown>) : null))
        .then((raw) => { accept(parseLiveScores(raw), raw); })
        .catch(() => undefined)
        .finally(() => {
          own.clear();
          if (controller === own) controller = null;
          inFlight = false;
        });
    };
    const onVisible = () => { if (document.visibilityState === "visible") poll(); };

    accept(readStored());
    poll();
    const timer = window.setInterval(poll, POLL_MS);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      controller?.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  return useMemo(() => applyLiveScores(teams, live), [teams, live]);
}
