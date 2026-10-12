import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";
import "vitest-axe/extend-expect";
import ScheduleSection from "../ScheduleSection";
import { scheduleBookmarksKey } from "@/hooks/public/use-schedule-bookmarks";
import { ALL_ROOMS, toSchedule } from "@/lib/public/schedule";

const schedule = toSchedule({
  days: [
    { id: "fri", label: "Friday", date: "2026-11-27" },
    { id: "sat", label: "Saturday", date: "2026-11-28" },
  ],
  rooms: [{ id: "r1", name: "Room 1" }, { id: "r2", name: "Room 2" }],
  categories: [
    { id: "ws", label: "Workshop", color: "#4B36A0" },
    { id: "party", label: "Party", color: "#762D76" },
    { id: "ev", label: "Special Event", color: "#363E63", hideInLegend: true },
  ],
  sessions: [
    { id: "fri-party", dayId: "fri", title: "Neon Party", artists: "DJ Kim", start: "22:00", roomId: ALL_ROOMS, categoryId: "party" },
    { id: "sat-a", dayId: "sat", title: "Hear it", artists: "Jaden", start: "10:00", end: "11:00", roomId: "r1", categoryId: "ws", track: "Musicality", description: "<p>Listen closely.</p>" },
    { id: "sat-b", dayId: "sat", title: "Spins", artists: "Lisa & Annika", start: "10:00", end: "11:00", roomId: "r2", categoryId: "ws" },
  ],
});

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 28, 12));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("ScheduleSection", () => {
  it("opens on today's festival day with room columns, track and time rows", () => {
    render(<ScheduleSection schedule={schedule} sectionId="s1" />);
    expect(screen.getByRole("tab", { name: "Saturday" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("heading", { name: "Room 1" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Room 2" })).toBeInTheDocument();
    expect(screen.getByText("Musicality")).toBeInTheDocument();
    // Row time, plus each card's own time (cards show it below 3 columns, like the app).
    expect(screen.getAllByText("10:00-11:00")).toHaveLength(3);
    const card = screen.getByRole("button", { name: /Spins, with Lisa & Annika, 10:00-11:00/ });
    expect(card).toHaveStyle({ backgroundColor: "#4B36A0" });
    expect(card.parentElement).toHaveStyle({ gridColumnStart: "2" });
  });

  it("switches day; an all-rooms session spans the grid", async () => {
    const user = userEvent.setup();
    render(<ScheduleSection schedule={schedule} sectionId="s1" />);
    await user.click(screen.getByRole("tab", { name: "Friday" }));
    const card = screen.getByRole("button", { name: /Neon Party/ });
    expect(card.parentElement).toHaveStyle({ gridColumn: "1 / -1" });
    expect(screen.queryByText("Hear it")).not.toBeInTheDocument();
  });

  it("shows the legend without hidden categories", () => {
    render(<ScheduleSection schedule={schedule} sectionId="s1" />);
    const legend = document.querySelector("[data-schedule-legend]") as HTMLElement;
    expect(within(legend).getByText("Workshop")).toBeInTheDocument();
    expect(within(legend).getByText("Party")).toBeInTheDocument();
    expect(within(legend).queryByText("Special Event")).not.toBeInTheDocument();
  });

  it("opens a session popup and bookmarks it on the device", async () => {
    const user = userEvent.setup();
    render(<ScheduleSection schedule={schedule} sectionId="s1" />);
    await user.click(screen.getByRole("button", { name: /Hear it/ }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Workshop · Musicality")).toBeInTheDocument();
    expect(within(dialog).getByText("Listen closely.")).toBeInTheDocument();
    expect(within(dialog).getByText("Room 1")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: /Add to my schedule/ }));
    expect(JSON.parse(localStorage.getItem(scheduleBookmarksKey("s1")) ?? "[]")).toEqual(["sat-a"]);
    expect(within(dialog).getByRole("button", { name: /Remove from my schedule/ })).toBeInTheDocument();
  });

  it("opens the popup inside the page's themed root so it inherits the theme", async () => {
    const user = userEvent.setup();
    render(
      <div data-theme-root style={{ "--card": "rgb(17, 21, 39)" } as React.CSSProperties}>
        <ScheduleSection schedule={schedule} sectionId="s1" />
      </div>,
    );
    await user.click(screen.getByRole("button", { name: /Spins/ }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog.closest("[data-theme-root]")).not.toBeNull();
  });

  it("filters to my bookmarked sessions", async () => {
    localStorage.setItem(scheduleBookmarksKey("s1"), JSON.stringify(["sat-b"]));
    const user = userEvent.setup();
    render(<ScheduleSection schedule={schedule} sectionId="s1" />);
    await user.click(screen.getByRole("button", { name: "Show only my bookmarked sessions" }));
    expect(screen.getByText("My Saturday")).toBeInTheDocument();
    expect(screen.getByText("10:00-11:00 · Room 2")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Hear it/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Friday" }));
    expect(screen.getByText(/No bookmarks for Friday yet/)).toBeInTheDocument();
  });

  it("hides bookmarks and legend when turned off", () => {
    render(
      <ScheduleSection schedule={{ ...schedule, enableBookmarks: false, showLegend: false }} sectionId="s1" />,
    );
    expect(screen.queryByRole("button", { name: /bookmarked sessions/ })).not.toBeInTheDocument();
    expect(document.querySelector("[data-schedule-legend]")).toBeNull();
  });

  it("styles a faction's session with the faction and shows it in the popup", async () => {
    const user = userEvent.setup();
    const withFaction = toSchedule({
      days: [{ id: "sat", label: "Saturday" }],
      rooms: [{ id: "r1", name: "Room 1" }],
      categories: [{ id: "fa", label: "Faction", color: "#B5410F" }],
      factions: [{
        id: "pir",
        name: "Piroufae",
        fullName: "The Piroufae Collective",
        color: "#1FAF7B",
        emblem: "https://cdn.test/pir.webp",
        background: "https://cdn.test/q.webp",
      }],
      sessions: [{ id: "s", dayId: "sat", title: "Attitude & Styling", artists: "Ola", start: "16:15", roomId: "r1", categoryId: "fa", factionId: "pir" }],
    });
    render(<ScheduleSection schedule={withFaction} sectionId="s1" />);
    const card = screen.getByRole("button", { name: /Attitude & Styling/ });
    expect(card).toHaveAttribute("data-faction", "pir");
    expect(card).toHaveStyle({ borderColor: "#1FAF7B" });
    expect(card.style.backgroundColor).toBe("");
    expect(within(card).getByAltText("The Piroufae Collective emblem")).toBeInTheDocument();
    await user.click(card);
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("The Piroufae Collective")).toBeInTheDocument();
    expect(within(dialog).getByAltText("The Piroufae Collective emblem")).toHaveClass("animate-neon-pulse");
  });

  it("renders an empty state without days", () => {
    render(<ScheduleSection schedule={toSchedule({})} sectionId="s1" />);
    expect(screen.getByText("No schedule added yet")).toBeInTheDocument();
  });

  it("has no axe violations", async () => {
    vi.useRealTimers();
    const { container } = render(<ScheduleSection schedule={schedule} sectionId="s1" />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
