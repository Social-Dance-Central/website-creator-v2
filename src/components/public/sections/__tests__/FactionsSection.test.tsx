import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { axe } from "vitest-axe";
import "vitest-axe/extend-expect";
import FactionsSection from "../FactionsSection";
import { toSchedule } from "@/lib/public/schedule";

const schedule = toSchedule({
  days: [{ id: "sat", label: "Saturday" }, { id: "sun", label: "Sunday" }],
  rooms: [{ id: "r1", name: "Room 1" }],
  factions: [
    {
      id: "pir",
      name: "Piroufae",
      fullName: "The Piroufae Collective",
      tagline: "Rooted in rhythm.",
      color: "#1FAF7B",
      emblem: "https://cdn.test/pir-emblem.webp",
      logo: "https://cdn.test/pir-logo.webp",
      background: "https://cdn.test/pir-quarters.webp",
    },
    { id: "spin", name: "Spinvokers", color: "#A558B7" },
  ],
  sessions: [
    { id: "choreo", dayId: "sun", title: "Piroufae Choreo", artists: "Linda", start: "18:00", end: "20:00", roomId: "r1", factionId: "pir" },
    { id: "styling", dayId: "sat", title: "Piroufae Styling", artists: "Ola", start: "16:15", end: "17:00", roomId: "r1", factionId: "pir" },
    { id: "other", dayId: "sat", title: "Open class", start: "10:00", roomId: "r1" },
  ],
});

describe("FactionsSection", () => {
  it("renders a card per faction with its logo, tagline and sessions in day order", () => {
    render(<FactionsSection schedule={schedule} showSessions />);
    const card = document.querySelector('[data-faction="pir"]') as HTMLElement;
    expect(card).toHaveStyle({ borderColor: "#1FAF7B" });
    expect(within(card).getByRole("heading", { name: "The Piroufae Collective" })).toHaveClass("sr-only");
    expect(within(card).getByAltText("The Piroufae Collective")).toHaveAttribute("src", "https://cdn.test/pir-logo.webp");
    expect(within(card).getByText("Rooted in rhythm.")).toBeInTheDocument();
    const rows = within(card).getAllByRole("listitem").map((li) => li.textContent);
    expect(rows).toEqual([
      "Piroufae StylingOla · Saturday 16:15-17:00 · Room 1",
      "Piroufae ChoreoLinda · Sunday 18:00-20:00 · Room 1",
    ]);
  });

  it("shows the faction name when there is no logo, and can hide sessions", () => {
    render(<FactionsSection schedule={schedule} showSessions={false} />);
    const card = document.querySelector('[data-faction="spin"]') as HTMLElement;
    expect(within(card).getByRole("heading", { name: "Spinvokers" })).not.toHaveClass("sr-only");
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
  });

  it("renders an empty state without factions", () => {
    render(<FactionsSection schedule={toSchedule({})} showSessions />);
    expect(screen.getByText("No factions added yet")).toBeInTheDocument();
  });

  it("has no axe violations", async () => {
    const { container } = render(<FactionsSection schedule={schedule} showSessions />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
