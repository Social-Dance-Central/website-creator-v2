import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import {
  applyLiveScores,
  LIVE_SCORES_STORAGE_KEY,
  parseLiveScores,
  useLiveTeams,
} from "@/hooks/public/use-live-scores";
import type { PublicScheduleTeam } from "@/lib/public/schedule";

const team = (id: string, points: number): PublicScheduleTeam => ({ id, name: id, fullName: id, points });
const TEAMS = [team("red", 1), team("blue", 2)];
const BUILT_AT = Date.parse("2026-10-28T10:00:00Z");

function scores(updatedAt: string, points: Record<string, unknown>) {
  return { v: 1, updatedAt, points };
}

function setRuntime(value: unknown) {
  (window as { __SDC_APP__?: unknown }).__SDC_APP__ = value;
}

describe("parseLiveScores / applyLiveScores", () => {
  it("parses the scores JSON and drops non-numeric points", () => {
    expect(parseLiveScores(scores("2026-10-28T11:00:00Z", { red: 5, blue: "7" }))).toEqual({
      updatedAt: Date.parse("2026-10-28T11:00:00Z"),
      points: { red: 5 },
    });
    expect(parseLiveScores(null)).toBeNull();
    expect(parseLiveScores({ updatedAt: "nope", points: {} })).toBeNull();
  });

  it("reads the festival-project source exactly like the CDN JSON (same shape, ISO time from server.js)", () => {
    // server.js (live-scores.mjs, backend source) answers { v: 1, updatedAt: <toISOString of the
    // project's updated_at>, points } — what installed apps on any build already parse.
    const fromBackend = { v: 1, updatedAt: new Date(Date.parse("2026-11-05T20:00:00.123456+00:00")).toISOString(), points: { red: 12, blue: 7.5 } };
    expect(parseLiveScores(fromBackend)).toEqual({ updatedAt: Date.parse("2026-11-05T20:00:00.123Z"), points: { red: 12, blue: 7.5 } });
    expect(parseLiveScores(scores("2026-11-05T20:00:00.123Z", { red: 12, blue: 7.5 }))).toEqual(parseLiveScores(fromBackend));
  });

  it("overrides only the teams the scores mention", () => {
    const live = { updatedAt: 1, points: { blue: 9 } };
    expect(applyLiveScores(TEAMS, live).map((t) => t.points)).toEqual([1, 9]);
    expect(applyLiveScores(TEAMS, null)).toBe(TEAMS);
  });

  it("parses the members' points (schema 34) and drops non-numeric ones", () => {
    expect(parseLiveScores({ ...scores("2026-10-28T11:00:00Z", { red: 5 }), members: { red: 3, blue: "x" } })).toEqual({
      updatedAt: Date.parse("2026-10-28T11:00:00Z"),
      points: { red: 5 },
      members: { red: 3 },
    });
    expect(parseLiveScores({ ...scores("2026-10-28T11:00:00Z", {}), members: [1] })).toEqual({ updatedAt: Date.parse("2026-10-28T11:00:00Z"), points: {} });
  });

  it("adds each team's members' points to its score, matching the team by name, full name or id", () => {
    const teams: PublicScheduleTeam[] = [
      { id: "t1", name: "Eledancers", fullName: "House of Eledancers", points: 4 },
      { id: "t2", name: "Spinvokers", fullName: "Spinvokers", points: 6 },
      { id: "t3", name: "Piroufae", fullName: "Piroufae", points: 0 },
    ];
    const live = {
      updatedAt: 1,
      points: { t1: 10 },
      // "house of eledancers" and "eledancers" are the same team; "nobody" matches no team.
      members: { eledancers: 5, "house of eledancers": 2, t2: 7, nobody: 100 },
    };
    // t1: scoreboard 10 + members 7; t2: no scoreboard row, keeps its baked 6 + members 7; t3 untouched.
    expect(applyLiveScores(teams, live).map((t) => t.points)).toEqual([17, 13, 0]);
    expect(applyLiveScores(teams, live)[2]).toBe(teams[2]);
  });
});

describe("useLiveTeams", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    setRuntime(undefined);
  });

  it("keeps the baked points outside an installed app (editor preview, websites)", () => {
    const { result } = renderHook(() => useLiveTeams(TEAMS));
    expect(result.current).toBe(TEAMS);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("applies scores published after the build and remembers them", async () => {
    setRuntime({ build: "b", builtAt: BUILT_AT, liveScores: true });
    const body = scores("2026-10-28T11:00:00Z", { red: 30 });
    fetchMock.mockResolvedValue({ status: 200, json: () => Promise.resolve(body) });
    const { result } = renderHook(() => useLiveTeams(TEAMS));
    await waitFor(() => { expect(result.current.map((t) => t.points)).toEqual([30, 2]); });
    expect(fetchMock).toHaveBeenCalledWith("/api/live-scores", { cache: "no-store", signal: expect.any(AbortSignal) });
    expect(JSON.parse(localStorage.getItem(LIVE_SCORES_STORAGE_KEY) ?? "null")).toEqual(body);
  });

  it("ignores scores older than the build, so a later full publish wins", async () => {
    vi.useFakeTimers();
    try {
      setRuntime({ build: "b", builtAt: BUILT_AT, liveScores: true });
      fetchMock.mockResolvedValue({ status: 200, json: () => Promise.resolve(scores("2026-10-28T09:00:00Z", { red: 30 })) });
      const { result } = renderHook(() => useLiveTeams(TEAMS));
      // Everything the poll could do has run (the answer is read and judged), then nothing changed.
      await act(async () => { await vi.advanceTimersByTimeAsync(1_000); });
      expect(fetchMock).toHaveBeenCalled();
      expect(result.current).toBe(TEAMS);
      expect(localStorage.getItem(LIVE_SCORES_STORAGE_KEY)).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("applies a festival-project copy (schema 34, with members) even when it predates the build: a republish never hides the app's scores", async () => {
    setRuntime({ build: "b", builtAt: BUILT_AT, liveScores: true });
    const body = { ...scores("2026-10-28T09:00:00Z", { red: 0, blue: 0 }), members: { red: 14, blue: 20 } };
    fetchMock.mockResolvedValue({ status: 200, json: () => Promise.resolve(body) });
    const { result } = renderHook(() => useLiveTeams(TEAMS));
    await waitFor(() => { expect(result.current.map((t) => t.points)).toEqual([14, 20]); });
  });

  it("shows the last stored scores when the network is unavailable", async () => {
    setRuntime({ build: "b", builtAt: BUILT_AT, liveScores: true });
    localStorage.setItem(LIVE_SCORES_STORAGE_KEY, JSON.stringify(scores("2026-10-28T11:00:00Z", { blue: 40 })));
    fetchMock.mockRejectedValue(new Error("offline"));
    const { result } = renderHook(() => useLiveTeams(TEAMS));
    await waitFor(() => { expect(result.current.map((t) => t.points)).toEqual([1, 40]); });
  });

  it("aborts a hung poll after the timeout so the next poll can run", async () => {
    vi.useFakeTimers();
    try {
      setRuntime({ build: "b", builtAt: BUILT_AT, liveScores: true });
      // Never settles on its own; only the abort signal ends it.
      fetchMock.mockImplementationOnce(
        (_url: string, init: RequestInit) =>
          new Promise((_resolve, reject) => {
            init.signal?.addEventListener("abort", () => { reject(new DOMException("aborted", "AbortError")); });
          }),
      );
      const body = scores("2026-10-28T11:00:00Z", { red: 30 });
      fetchMock.mockResolvedValue({ status: 200, json: () => Promise.resolve(body) });
      const { result } = renderHook(() => useLiveTeams(TEAMS));
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const signal = (fetchMock.mock.calls[0]?.[1] as RequestInit).signal as AbortSignal;
      expect(signal.aborted).toBe(false);

      await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
      expect(signal.aborted).toBe(true);

      // The 15s tick now polls again instead of being blocked by the stuck request.
      await act(async () => { await vi.advanceTimersByTimeAsync(5_000); });
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(result.current.map((t) => t.points)).toEqual([30, 2]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("aborts the in-flight request on unmount", () => {
    setRuntime({ build: "b", builtAt: BUILT_AT, liveScores: true });
    fetchMock.mockReturnValue(new Promise(() => undefined));
    const { unmount } = renderHook(() => useLiveTeams(TEAMS));
    const signal = (fetchMock.mock.calls[0]?.[1] as RequestInit).signal as AbortSignal;
    expect(signal.aborted).toBe(false);
    unmount();
    expect(signal.aborted).toBe(true);
  });
});
