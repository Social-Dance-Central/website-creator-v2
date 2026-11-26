/**
 * The home scoreboard's hide contract (Settings → App layout → Scoreboard points):
 * - showing: each card prints its real points;
 * - hidden: every card prints "??" and no real number;
 * - hidden + a live change: the order freezes where it was, so the cards stop
 *   reshuffling before the reveal (the real ranking is still what hiding captured).
 */
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AppScoreboard } from "../AppScoreboard";
import type { PublicSchedule, PublicScheduleTeam } from "@/lib/public/schedule";

const team = (id: string, name: string, points: number): PublicScheduleTeam => ({ id, name, fullName: name, points });

const schedule = (teams: PublicScheduleTeam[]): PublicSchedule => ({ teams } as PublicSchedule);

/** Team ids in the DOM (rank) order, top three then the rest. */
function domOrder(): string[] {
  return Array.from(document.querySelectorAll("[data-team]")).map((el) => el.getAttribute("data-team") ?? "");
}

describe("AppScoreboard hidden points", () => {
  it("shows the real points when not hidden", () => {
    render(<AppScoreboard schedule={schedule([team("a", "Alpha", 10), team("b", "Beta", 30)])} />);
    expect(screen.getByText("30")).toBeInTheDocument();
    expect(screen.getByText("10")).toBeInTheDocument();
    expect(screen.queryByText("??")).not.toBeInTheDocument();
  });

  it("replaces every number with ?? when hidden", () => {
    render(<AppScoreboard scoresHidden schedule={schedule([team("a", "Alpha", 10), team("b", "Beta", 30)])} />);
    expect(screen.queryByText("30")).not.toBeInTheDocument();
    expect(screen.queryByText("10")).not.toBeInTheDocument();
    expect(screen.getAllByText("??")).toHaveLength(2);
    // The rank badges are gone too — the numbers would give the standings away.
    expect(screen.queryByText("1")).not.toBeInTheDocument();
    expect(screen.queryByText("2")).not.toBeInTheDocument();
    expect(screen.queryByText("Rank")).not.toBeInTheDocument();
    // Order still reflects the real ranking (Beta ahead of Alpha).
    expect(domOrder()).toEqual(["b", "a"]);
  });

  it("shows the rank badges when not hidden", () => {
    render(<AppScoreboard schedule={schedule([team("a", "Alpha", 10), team("b", "Beta", 30)])} />);
    expect(screen.getByText("1")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
  });

  it("freezes the order once hidden, so a later score change does not reshuffle it", () => {
    const { rerender } = render(
      <AppScoreboard scoresHidden schedule={schedule([team("a", "Alpha", 10), team("b", "Beta", 30), team("c", "Gamma", 5)])} />,
    );
    expect(domOrder()).toEqual(["b", "a", "c"]);
    // Alpha surges past Beta while hidden — the frozen board must not move.
    rerender(
      <AppScoreboard scoresHidden schedule={schedule([team("a", "Alpha", 999), team("b", "Beta", 30), team("c", "Gamma", 5)])} />,
    );
    expect(domOrder()).toEqual(["b", "a", "c"]);
  });
});
