import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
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

  it("overrides only the teams the scores mention", () => {
    const live = { updatedAt: 1, points: { blue: 9 } };
    expect(applyLiveScores(TEAMS, live).map((t) => t.points)).toEqual([1, 9]);
    expect(applyLiveScores(TEAMS, null)).toBe(TEAMS);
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
    expect(fetchMock).toHaveBeenCalledWith("/api/live-scores", { cache: "no-store" });
    expect(JSON.parse(localStorage.getItem(LIVE_SCORES_STORAGE_KEY) ?? "null")).toEqual(body);
  });

  it("ignores scores older than the build, so a later full publish wins", async () => {
    setRuntime({ build: "b", builtAt: BUILT_AT, liveScores: true });
    fetchMock.mockResolvedValue({ status: 200, json: () => Promise.resolve(scores("2026-10-28T09:00:00Z", { red: 30 })) });
    const { result } = renderHook(() => useLiveTeams(TEAMS));
    await waitFor(() => { expect(fetchMock).toHaveBeenCalled(); });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(result.current).toBe(TEAMS);
  });

  it("shows the last stored scores when the network is unavailable", async () => {
    setRuntime({ build: "b", builtAt: BUILT_AT, liveScores: true });
    localStorage.setItem(LIVE_SCORES_STORAGE_KEY, JSON.stringify(scores("2026-10-28T11:00:00Z", { blue: 40 })));
    fetchMock.mockRejectedValue(new Error("offline"));
    const { result } = renderHook(() => useLiveTeams(TEAMS));
    await waitFor(() => { expect(result.current.map((t) => t.points)).toEqual([1, 40]); });
  });
});
