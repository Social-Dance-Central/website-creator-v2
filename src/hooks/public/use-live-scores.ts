/**
 * @file use-live-scores.ts
 * @description Live team points for the app's home scoreboard (editor: Schedule
 * tab → Teams → "Publish scores"). Two live sources, same overlay:
 *  - An exported app whose index.html set `window.__SDC_APP__.liveScores`: its
 *    server.js proxies the scores JSON at `/api/live-scores`.
 *  - The editor preview with a valid festival app backend: it reads the SAME rows
 *    the app's server.js serves straight from the backend (anon key, public RLS
 *    read) via `fetchBackendScores`, so the preview matches the installed app.
 * Websites and a preview without a backend keep the baked points. Polls every 15s
 * while visible and at once on every return to the foreground. Scores older than the
 * build (`builtAt`) are ignored, so a later full publish is never undone by older live
 * scores — except a copy from the festival project at schema 34 (it carries `members`):
 * the app owns those scores, so a republish never hides them behind the baked points.
 * The preview has no build, so it accepts any publish. The last accepted copy is kept in
 * localStorage for offline launches (installed app only; the preview never touches that
 * storage). Applied after mount so hydration matches the prerendered HTML. Export-safe.
 */
import { useEffect, useMemo, useState } from "react";
import { findTeam } from "@/components/public/account/account-ui";
import { listenForeground } from "@/lib/public/foreground-events";
import type { AppBackendPublic } from "@/lib/public/app-backend-public";
import type { PublicScheduleTeam } from "@/lib/public/schedule";
import { readStorageString, writeStorageString } from "@/lib/storage";
import { timeoutSignal, type TimeoutSignal } from "@/lib/public/timeout-signal";

export interface LiveScores {
  /** Epoch ms of the "Publish scores" click. */
  updatedAt: number;
  /** Team id → points. */
  points: Record<string, number>;
  /**
   * Lower-cased team name → the personal points of everyone on it (festival schema 34),
   * added to that team's score. Absent from an older project or the media CDN copy.
   */
  members?: Record<string, number>;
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
  if (!record.members || typeof record.members !== "object" || Array.isArray(record.members)) return { updatedAt, points };
  const members: Record<string, number> = {};
  for (const [team, n] of Object.entries(record.members as Record<string, unknown>)) {
    if (typeof n === "number" && Number.isFinite(n)) members[team] = n;
  }
  return { updatedAt, points, members };
}

/**
 * Team id → the personal points of its members: each team name in `members` is matched to
 * its team like a person's team is everywhere else (id, name or full name, case-insensitive).
 * A name no team matches counts for nobody.
 */
export function teamMemberPoints(
  teams: readonly PublicScheduleTeam[],
  members: Readonly<Record<string, number>> | undefined,
): Map<string, number> {
  const byTeam = new Map<string, number>();
  if (!members) return byTeam;
  for (const [name, points] of Object.entries(members)) {
    const team = findTeam(teams, name);
    if (team) byTeam.set(team.id, (byTeam.get(team.id) ?? 0) + points);
  }
  return byTeam;
}

/**
 * `teams` with their live points: the scoreboard total (teams the scores don't mention keep
 * theirs) plus their members' personal points.
 */
export function applyLiveScores(
  teams: readonly PublicScheduleTeam[],
  live: LiveScores | null,
): readonly PublicScheduleTeam[] {
  if (!live) return teams;
  const members = teamMemberPoints(teams, live.members);
  return teams.map((team) => {
    const board = live.points[team.id];
    const fromMembers = members.get(team.id) ?? 0;
    if (typeof board !== "number" && fromMembers === 0) return team;
    return { ...team, points: (typeof board === "number" ? board : team.points) + fromMembers };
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

/**
 * The live scoreboard read straight from the festival app backend with the PUBLIC
 * anon key — the same rows the installed app's server.js serves (live-scores.mjs),
 * so the editor preview shows exactly what the app shows: the publish time
 * (`live_scores_meta`), the team points (`live_scores`) and each team's members'
 * personal points (`team_member_points`, schema 34; a project before it answers 404
 * and the scoreboard shows alone). Preview-only: no seqlock retry — a momentary
 * mixed read self-heals on the next poll. Never throws on an HTTP status; a network
 * failure (or an aborted poll) rejects and the caller swallows it. `null` when there
 * is nothing published yet or the answer is unusable.
 */
export async function fetchBackendScores(
  backend: AppBackendPublic,
  signal: AbortSignal,
): Promise<LiveScores | null> {
  const base = `${backend.url}/rest/v1/`;
  const headers: Record<string, string> = { apikey: backend.anonKey, Accept: "application/json" };
  // A legacy anon key is a JWT and also goes in Authorization; a publishable key does not.
  if (backend.anonKey.split(".").length === 3) headers.Authorization = `Bearer ${backend.anonKey}`;
  const read = async (path: string): Promise<unknown> => {
    const res = await fetch(base + path, { headers, signal, redirect: "error" });
    if (!res.ok) {
      res.body?.cancel().catch(() => undefined);
      return null;
    }
    return res.json() as Promise<unknown>;
  };

  const meta = await read("live_scores_meta?select=updated_at&id=eq.1");
  const metaRow = Array.isArray(meta) ? (meta[0] as { updated_at?: unknown } | undefined) : undefined;
  const updatedAt = typeof metaRow?.updated_at === "string" ? metaRow.updated_at : null;
  if (!updatedAt) return null; // Never published (or no backend table): keep the baked points.

  const rows = await read("live_scores?select=team_id,points&order=team_id.asc&limit=1000");
  if (!Array.isArray(rows)) return null;
  const points: Record<string, number> = {};
  for (const row of rows as { team_id?: unknown; points?: unknown }[]) {
    // PostgREST may send a numeric column as a string.
    const n = typeof row.points === "string" ? Number(row.points) : row.points;
    if (typeof row.team_id === "string" && typeof n === "number" && Number.isFinite(n)) points[row.team_id] = n;
  }

  // Members' personal points (schema 34); a 404/other failure just omits them.
  const memberRows = await read("rpc/team_member_points");
  const payload: { updatedAt: string; points: Record<string, number>; members?: Record<string, number> } = { updatedAt, points };
  if (memberRows && typeof memberRows === "object" && !Array.isArray(memberRows)) {
    const members: Record<string, number> = {};
    for (const [team, value] of Object.entries(memberRows as Record<string, unknown>)) {
      const n = typeof value === "string" ? Number(value) : value;
      if (typeof n === "number" && Number.isFinite(n)) members[team] = n;
    }
    payload.members = members;
  }
  return parseLiveScores(payload);
}

/** The festival app backend the editor preview reads live scores from (none → baked points). */
export interface LiveScoresPreview {
  backend: AppBackendPublic;
}

export function useLiveTeams(
  teams: readonly PublicScheduleTeam[],
  preview?: LiveScoresPreview | null,
): readonly PublicScheduleTeam[] {
  const [live, setLive] = useState<LiveScores | null>(null);
  // Primitive deps so the exported app (both undefined) runs the effect once, and the
  // preview re-subscribes only when the backend connection actually changes.
  const previewUrl = preview?.backend.url;
  const previewKey = preview?.backend.anonKey;

  useEffect(() => {
    const backend = previewUrl && previewKey ? { url: previewUrl, anonKey: previewKey } : null;
    // Preview: read the festival backend directly. Exported app: the window flag its
    // index.html baked in gates the /api/live-scores poll. Anything else keeps the baked points.
    const runtime = backend ? null : appRuntime();
    if (!backend && runtime?.liveScores !== true) return;
    // The preview has no build, so no publish is "older than the build": accept any.
    const builtAt = backend ? 0 : typeof runtime?.builtAt === "number" ? runtime.builtAt : 0;
    let latest = 0;
    let stopped = false;
    let inFlight = false;
    let controller: TimeoutSignal | null = null;

    const accept = (next: LiveScores | null, raw?: unknown) => {
      // The build gate keeps an older editor publish from undoing a newer full publish. A copy
      // with `members` comes from the festival project at schema 34, which owns the scores (the
      // editor no longer publishes them): it always applies, even when it predates a republish.
      if (stopped || !next || next.updatedAt <= latest) return;
      if (next.updatedAt <= builtAt && !next.members) return;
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
      const done = () => {
        own.clear();
        if (controller === own) controller = null;
        inFlight = false;
      };
      if (backend) {
        // No localStorage copy: the preview must never pollute (or read) an installed app's cache.
        fetchBackendScores(backend, own.signal)
          .then((next) => { accept(next); })
          .catch(() => undefined)
          .finally(done);
        return;
      }
      fetch("/api/live-scores", { cache: "no-store", signal: own.signal })
        .then((res) => (res.status === 200 ? (res.json() as Promise<unknown>) : null))
        .then((raw) => { accept(parseLiveScores(raw), raw); })
        .catch(() => undefined)
        .finally(done);
    };

    if (!backend) accept(readStored());
    poll();
    const timer = window.setInterval(poll, POLL_MS);
    const stopForeground = listenForeground({ onVisible: poll });
    return () => {
      stopped = true;
      controller?.abort();
      window.clearInterval(timer);
      stopForeground();
    };
  }, [previewUrl, previewKey]);

  return useMemo(() => applyLiveScores(teams, live), [teams, live]);
}
