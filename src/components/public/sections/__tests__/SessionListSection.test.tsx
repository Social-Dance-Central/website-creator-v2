import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { axe } from "vitest-axe";
import "vitest-axe/extend-expect";
import SessionListSection from "../SessionListSection";
import { ALL_ROOMS, toSchedule, toSessionListItems } from "@/lib/public/schedule";

const schedule = toSchedule({
  days: [{ id: "sat", label: "Saturday" }],
  rooms: [{ id: "r1", name: "Room 1" }, { id: "r2", name: "Room 2" }],
  teams: [
    { id: "pir", name: "Piroufae", fullName: "The Piroufae Collective", color: "#1FAF7B", emblem: "https://cdn.test/pir.webp" },
    { id: "spin", name: "Spinvokers", fullName: "Spinvokers Syndicate", color: "#A558B7" },
  ],
  sessions: [
    { id: "intro", dayId: "sat", title: "Intro to battles", artists: "Bachata Beyond", start: "15:30", end: "16:00", roomId: ALL_ROOMS },
    { id: "pir-styling", dayId: "sat", title: "Piroufae Styling", artists: "Ola", start: "16:15", roomId: "r1", teamId: "pir" },
    { id: "spin-styling", dayId: "sat", title: "Spinvokers Styling", artists: "Vicky", start: "16:15", roomId: "r2", teamId: "spin" },
    { id: "battles", dayId: "sat", title: "Styling Battles in each Room", timeLabel: "After shows", roomId: ALL_ROOMS },
  ],
});

const entries = toSessionListItems([
  { id: "1", kind: "session", sessionId: "intro" },
  { id: "2", kind: "heading", text: "Team attitude & styling · 16:15–17:00" },
  { id: "3", kind: "team", sessionId: "pir-styling" },
  { id: "4", kind: "team", sessionId: "spin-styling" },
  { id: "5", kind: "session", sessionId: "battles", detail: "After the shows, Saturday night." },
  { id: "6", kind: "session", sessionId: "deleted-session" },
  { id: "7", kind: "bogus" },
]);

describe("SessionListSection", () => {
  it("renders boxes, headings and grouped team rows in order", () => {
    const { container } = render(<SessionListSection schedule={schedule} items={entries} />);
    expect(screen.getByText("Intro to battles")).toBeInTheDocument();
    expect(screen.getByText("Bachata Beyond · 15:30-16:00 · Main Room")).toBeInTheDocument();
    expect(screen.getByText("Team attitude & styling · 16:15–17:00")).toBeInTheDocument();
    // Consecutive team entries share one list.
    expect(container.querySelectorAll("ul")).toHaveLength(1);
    const rows = screen.getAllByRole("listitem");
    expect(rows.map((r) => r.textContent)).toEqual([
      "The Piroufae CollectiveOlaRoom 1",
      "Spinvokers SyndicateVickyRoom 2",
    ]);
    expect(rows[0]).toHaveStyle({ borderColor: "#1FAF7B" });
    expect(screen.getByText("After the shows, Saturday night.")).toBeInTheDocument();
  });

  it("keys team rows by entry, so a session listed twice in a row renders twice without a key clash (ARCH-SCHED-10)", () => {
    const errors: unknown[] = [];
    const original = console.error;
    console.error = (...args: unknown[]) => { errors.push(args); };
    try {
      render(<SessionListSection schedule={schedule} items={toSessionListItems([
        { id: "a", kind: "team", sessionId: "pir-styling" },
        { id: "b", kind: "team", sessionId: "pir-styling" },
      ])} />);
    } finally {
      console.error = original;
    }
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(errors.map(String).join("\n")).not.toMatch(/same key/);
  });

  it("renders a heading entry as a real heading (ARCH-SCHED-13)", () => {
    render(<SessionListSection schedule={schedule} items={entries} />);
    expect(screen.getByRole("heading", { name: "Team attitude & styling · 16:15–17:00" })).toBeInTheDocument();
  });

  it("skips entries whose session no longer exists and unknown kinds", () => {
    expect(entries.map((e) => e.id)).toEqual(["1", "2", "3", "4", "5", "6"]);
    render(<SessionListSection schedule={schedule} items={entries.slice(5)} />);
    expect(screen.getByText("No sessions listed yet")).toBeInTheDocument();
  });

  it("has no axe violations", async () => {
    const { container } = render(<SessionListSection schedule={schedule} items={entries} />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
