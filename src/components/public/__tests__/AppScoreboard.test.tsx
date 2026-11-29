/**
 * The home scoreboard's hide contract (Settings → App layout → Scoreboard points):
 * - showing: each card prints its real points;
 * - hidden: every card prints "-" and no real number;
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
    expect(screen.queryByText("-")).not.toBeInTheDocument();
  });

  it("replaces every number with - when hidden", () => {
    render(<AppScoreboard scoresHidden schedule={schedule([team("a", "Alpha", 10), team("b", "Beta", 30)])} />);
    expect(screen.queryByText("30")).not.toBeInTheDocument();
    expect(screen.queryByText("10")).not.toBeInTheDocument();
    expect(screen.getAllByText("-")).toHaveLength(2);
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

  it("shows the hidden-points image whole on the middle (1st) card only, under its -", () => {
    render(
      <AppScoreboard
        scoresHidden
        hiddenImage="/cover.png"
        schedule={schedule([team("a", "Alpha", 10), team("b", "Beta", 30), team("c", "Gamma", 5), team("d", "Delta", 1)])}
      />,
    );
    const images = document.querySelectorAll("[data-hidden-points-image]");
    expect(images).toHaveLength(1);
    const image = images[0] as HTMLImageElement;
    expect(image.getAttribute("src")).toBe("/cover.png");
    // On the leader's card, which the podium places in the middle.
    const card = image.closest("[data-team]");
    expect(card?.getAttribute("data-team")).toBe("b");
    expect((card as HTMLElement).style.order).toBe("2");
    // Whole image, decorative, click-through, under the card's "-".
    expect(image.className).toContain("object-contain");
    expect(image).toHaveAttribute("aria-hidden");
    expect(image.className).toContain("pointer-events-none");
    expect(image.className).toContain("z-10");
    const mark = Array.from(card?.querySelectorAll("span") ?? []).find((el) => el.textContent === "-");
    expect(mark?.className).toContain("z-20");
  });

  it("keeps the saved order while hidden, whatever the points say, on every render", () => {
    // Published points all 0 (tie order a, b, c); the order saved at Hide is c, a, b.
    const teams = [team("a", "Alpha", 0), team("b", "Beta", 0), team("c", "Gamma", 0)];
    const { rerender, unmount } = render(<AppScoreboard scoresHidden hiddenOrder={["c", "a", "b"]} schedule={schedule(teams)} />);
    expect(domOrder()).toEqual(["c", "a", "b"]);
    // Live points arrive and would rank b first: the order stays.
    rerender(
      <AppScoreboard scoresHidden hiddenOrder={["c", "a", "b"]} schedule={schedule([team("a", "Alpha", 5), team("b", "Beta", 99), team("c", "Gamma", 1)])} />,
    );
    expect(domOrder()).toEqual(["c", "a", "b"]);
    // A fresh load (new mount) with other points: same saved order.
    unmount();
    render(<AppScoreboard scoresHidden hiddenOrder={["c", "a", "b"]} schedule={schedule([team("a", "Alpha", 50), team("b", "Beta", 9), team("c", "Gamma", 1)])} />);
    expect(domOrder()).toEqual(["c", "a", "b"]);
  });

  it("places teams the saved order doesn't name after it, and skips unknown ids", () => {
    render(
      <AppScoreboard
        scoresHidden
        hiddenOrder={["gone", "b"]}
        schedule={schedule([team("a", "Alpha", 10), team("b", "Beta", 1), team("c", "Gamma", 5)])}
      />,
    );
    expect(domOrder()).toEqual(["b", "a", "c"]);
  });

  it("ignores the saved order while the points show", () => {
    render(<AppScoreboard hiddenOrder={["a", "b"]} schedule={schedule([team("a", "Alpha", 1), team("b", "Beta", 30)])} />);
    expect(domOrder()).toEqual(["b", "a"]);
  });

  it("loads the hidden-points image as the small resized CDN copy, not the original upload", () => {
    const original = "https://media.socialdancecentral.com/pages/p1/media/abc-cover.png";
    render(<AppScoreboard scoresHidden hiddenImage={original} schedule={schedule([team("a", "Alpha", 10), team("b", "Beta", 30)])} />);
    const src = document.querySelector("[data-hidden-points-image]")?.getAttribute("src") ?? "";
    expect(src).toBe(`${original}__w400.v2.webp`);
  });

  it("shows no hidden-points image while the points show", () => {
    render(<AppScoreboard hiddenImage="/cover.png" schedule={schedule([team("a", "Alpha", 10), team("b", "Beta", 30)])} />);
    expect(document.querySelector("[data-hidden-points-image]")).toBeNull();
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
