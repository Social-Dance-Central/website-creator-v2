import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { OrganizerApi, TeamPointsSetup, TeamPreset } from "@/lib/public/organizer-api";
import type { PublicScheduleTeam } from "@/lib/public/schedule";
import { TeamPointsPanel } from "../TeamPointsPanel";

const TEAMS: PublicScheduleTeam[] = [
  { id: "piroufae", name: "Piroufae", fullName: "Piroufae", color: "#22c55e" } as PublicScheduleTeam,
  { id: "spinvokers", name: "Spinvokers", fullName: "Spinvokers", color: "#3b82f6" } as PublicScheduleTeam,
];

/** A fake OrganizerApi for the team-points screen: a live scoreboard and a preset, kept in memory. */
function fakeApi() {
  const presets: TeamPreset[] = [{ id: "p1", name: "Winning a Battle", points: 2 }];
  const totals = new Map<string, number>([["piroufae", 10]]);
  const teamPointsSetup = vi.fn(
    async (): Promise<TeamPointsSetup> => ({ presets: [...presets], teams: [...totals].map(([teamId, points]) => ({ teamId, points })) }),
  );
  const adjustTeamScore = vi.fn(async (teamId: string, points: number) => {
    const total = (totals.get(teamId) ?? 0) + points;
    totals.set(teamId, total);
    return { teamId, points, total };
  });
  const saveTeamPreset = vi.fn(async (preset: { name: string; points: number }) => {
    const saved = { id: `p${String(presets.length + 1)}`, name: preset.name, points: preset.points };
    presets.push(saved);
    return saved;
  });
  const removeTeamPreset = vi.fn(async (id: string) => {
    presets.splice(presets.findIndex((p) => p.id === id), 1);
  });
  const api = { teamPointsSetup, adjustTeamScore, saveTeamPreset, removeTeamPreset } as unknown as OrganizerApi;
  return { api, mocks: { teamPointsSetup, adjustTeamScore, saveTeamPreset, removeTeamPreset } };
}

afterEach(() => { vi.restoreAllMocks(); });

describe("TeamPointsPanel", () => {
  it("lists each schedule team with its current scoreboard total", async () => {
    const { api } = fakeApi();
    render(<TeamPointsPanel api={api} teams={TEAMS} onBack={vi.fn()} />);
    expect(await screen.findByText("Piroufae")).toBeInTheDocument();
    expect(screen.getByText("10 points")).toBeInTheDocument();
    // A team with no scoreboard row yet shows 0.
    expect(screen.getByText("0 points")).toBeInTheDocument();
  });

  it("adds a preset's points to a team and shows the new total", async () => {
    const { api, mocks } = fakeApi();
    const user = userEvent.setup();
    render(<TeamPointsPanel api={api} teams={TEAMS} onBack={vi.fn()} />);
    await user.click(await screen.findByRole("button", { name: /Spinvokers/ }));
    await user.click(await screen.findByRole("button", { name: /Winning a Battle/ }));
    expect(mocks.adjustTeamScore).toHaveBeenCalledWith("spinvokers", 2, "Winning a Battle", expect.any(String));
    expect(await screen.findByTestId("team-points-result")).toHaveTextContent("+2 to Spinvokers · now 2");
  });

  it("adds a typed amount with an optional reason", async () => {
    const { api, mocks } = fakeApi();
    const user = userEvent.setup();
    render(<TeamPointsPanel api={api} teams={TEAMS} onBack={vi.fn()} />);
    await user.click(await screen.findByRole("button", { name: /Piroufae/ }));
    await user.type(screen.getByLabelText("Reason (optional)"), "Floor points");
    await user.type(screen.getByLabelText("Points"), "5");
    await user.click(screen.getByRole("button", { name: /^Add$/ }));
    expect(mocks.adjustTeamScore).toHaveBeenCalledWith("piroufae", 5, "Floor points", expect.any(String));
    expect(await screen.findByTestId("team-points-result")).toHaveTextContent("+5 to Piroufae · now 15");
  });

  it("manages the quick buttons (add and remove a preset)", async () => {
    const { api, mocks } = fakeApi();
    const user = userEvent.setup();
    render(<TeamPointsPanel api={api} teams={TEAMS} onBack={vi.fn()} />);
    await screen.findByText("Piroufae");
    await user.type(screen.getByLabelText("Button name"), "Choreo 1st");
    await user.type(screen.getByLabelText("Points"), "40");
    await user.click(screen.getByRole("button", { name: /Add button/ }));
    expect(mocks.saveTeamPreset).toHaveBeenCalledWith({ name: "Choreo 1st", points: 40 });
    await user.click(await screen.findByRole("button", { name: "Remove Winning a Battle" }));
    expect(mocks.removeTeamPreset).toHaveBeenCalledWith("p1");
  });

  it("opens the big-screen podium and reveals 2nd place before the winner", async () => {
    const { api } = fakeApi();
    const user = userEvent.setup();
    render(<TeamPointsPanel api={api} teams={TEAMS} onBack={vi.fn()} />);
    // Wait for the live totals so the podium ranks on the real score (Piroufae 10 > Spinvokers 0).
    await screen.findByText("10 points");
    await user.click(screen.getByRole("button", { name: /Big screen/ }));
    const stage = await screen.findByTestId("podium-reveal");
    const rankEl = (rank: string) => stage.querySelector(`[data-rank="${rank}"]`);
    // Nothing shown until the presenter reveals.
    expect(rankEl("1")?.getAttribute("data-revealed")).toBe("false");
    expect(rankEl("2")?.getAttribute("data-revealed")).toBe("false");
    // First reveal → 2nd place (Spinvokers), winner still hidden.
    await user.click(screen.getByRole("button", { name: /Reveal next/ }));
    expect(rankEl("2")?.getAttribute("data-revealed")).toBe("true");
    expect(rankEl("1")?.getAttribute("data-revealed")).toBe("false");
    // Second reveal → the winner.
    await user.click(screen.getByRole("button", { name: /Reveal next/ }));
    expect(rankEl("1")?.getAttribute("data-revealed")).toBe("true");
  });

  it("goes back to the places screen", async () => {
    const onBack = vi.fn();
    const { api } = fakeApi();
    const user = userEvent.setup();
    render(<TeamPointsPanel api={api} teams={TEAMS} onBack={onBack} />);
    await user.click(await screen.findByRole("button", { name: /Back/ }));
    expect(onBack).toHaveBeenCalled();
  });
});
