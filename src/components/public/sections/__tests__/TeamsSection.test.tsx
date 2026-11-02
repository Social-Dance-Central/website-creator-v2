import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { axe } from "vitest-axe";
import "vitest-axe/extend-expect";
import TeamsSection from "../TeamsSection";
import { toSchedule } from "@/lib/public/schedule";

const schedule = toSchedule({
  days: [{ id: "sat", label: "Saturday" }, { id: "sun", label: "Sunday" }],
  rooms: [{ id: "r1", name: "Room 1" }],
  teams: [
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
    { id: "choreo", dayId: "sun", title: "Piroufae Choreo", artists: "Linda", start: "18:00", end: "20:00", roomId: "r1", teamId: "pir" },
    { id: "styling", dayId: "sat", title: "Piroufae Styling", artists: "Ola", start: "16:15", end: "17:00", roomId: "r1", teamId: "pir" },
    { id: "other", dayId: "sat", title: "Open class", start: "10:00", roomId: "r1" },
  ],
});

describe("TeamsSection", () => {
  it("renders a card per team with its logo, tagline and sessions in day order", () => {
    render(<TeamsSection schedule={schedule} showSessions />);
    const card = document.querySelector('[data-team="pir"]') as HTMLElement;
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

  it("shows the team name when there is no logo, and can hide sessions", () => {
    render(<TeamsSection schedule={schedule} showSessions={false} />);
    const card = document.querySelector('[data-team="spin"]') as HTMLElement;
    expect(within(card).getByRole("heading", { name: "Spinvokers" })).not.toHaveClass("sr-only");
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
  });

  it("adds the halo and pulsing emblem only when team glow is on", () => {
    const { unmount } = render(<TeamsSection schedule={schedule} showSessions />);
    const plain = document.querySelector('[data-team="pir"]') as HTMLElement;
    expect(plain.style.boxShadow).toBe("");
    expect(plain.querySelector("img.h-40")).not.toHaveClass("animate-neon-pulse");
    unmount();
    render(<TeamsSection schedule={{ ...schedule, teamGlow: true }} showSessions />);
    const glowing = document.querySelector('[data-team="pir"]') as HTMLElement;
    expect(glowing.style.boxShadow).toContain("color-mix");
    expect(glowing.querySelector("img.h-40")).toHaveClass("animate-neon-pulse");
  });

  it("shows the team art from the media CDN's resized variants, not the original uploads (ARCH-SCHED-5)", () => {
    const cdn = "https://media.socialdancecentral.com/teams";
    const onCdn = toSchedule({
      teams: [{ id: "pir", name: "Piroufae", emblem: `${cdn}/emblem.png`, logo: `${cdn}/logo.png`, background: `${cdn}/bg.jpg` }],
    });
    render(<TeamsSection schedule={onCdn} showSessions={false} />);
    const srcs = [...document.querySelectorAll<HTMLImageElement>('[data-team="pir"] img')].map((img) => img.getAttribute("src"));
    expect(srcs).toHaveLength(3);
    for (const src of srcs) {
      expect(src).toContain("__w");
      expect(src?.endsWith(".webp")).toBe(true);
    }
  });

  it("writes a team's session rows in the theme's ink on the theme's surface, readable on a light theme too", () => {
    render(<TeamsSection schedule={schedule} showSessions />);
    const card = document.querySelector('[data-team="pir"]') as HTMLElement;
    for (const row of within(card).getAllByRole("listitem")) {
      expect(row).toHaveClass("bg-background/70");
      expect(row.className).not.toMatch(/\b(text|border)-white/);
      const title = row.firstElementChild as HTMLElement;
      expect(title).toHaveClass("text-foreground");
      expect(title.className).not.toMatch(/\btext-white\b/);
    }
  });

  it("renders an empty state without teams", () => {
    render(<TeamsSection schedule={toSchedule({})} showSessions />);
    expect(screen.getByText("No teams added yet")).toBeInTheDocument();
  });

  it("has no axe violations", async () => {
    const { container } = render(<TeamsSection schedule={schedule} showSessions />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
