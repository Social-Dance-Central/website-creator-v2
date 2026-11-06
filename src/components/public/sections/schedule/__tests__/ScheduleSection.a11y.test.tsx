/**
 * Keyboard and ARIA behaviour of the Schedule section: the day tabs (WAI-ARIA tabs
 * pattern: roving tabindex, arrow/Home/End, tab → tabpanel wiring) and the Level /
 * Category dropdowns (the shared accessible select: arrow-key navigation, Enter to
 * choose, Escape to close, focus back on the trigger, a trigger name that carries
 * the current choice), plus the session cards' accessible names.
 */
import { act, render, screen, within } from "@testing-library/react";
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
    { id: "sun", label: "Sunday", date: "2026-11-29" },
  ],
  rooms: [{ id: "r1", name: "Room 1" }, { id: "r2", name: "Room 2" }],
  categories: [{ id: "ws", label: "Workshop", color: "#4B36A0" }, { id: "party", label: "Party", color: "#762D76" }],
  levels: [{ id: "open", label: "Open level", color: "#15803D" }, { id: "inter", label: "Intermediate" }, { id: "adv", label: "Advanced" }],
  sessions: [
    { id: "fri-party", dayId: "fri", title: "Neon Party", start: "22:00", roomId: ALL_ROOMS, categoryId: "party" },
    { id: "sat-a", dayId: "sat", title: "Hear it", artists: "Jaden", start: "10:00", end: "11:00", roomId: "r1", categoryId: "ws", levelId: "open" },
    { id: "sat-b", dayId: "sat", title: "Spins", artists: "Lisa", start: "10:00", end: "11:00", roomId: "r2", categoryId: "ws", levelId: "inter" },
    { id: "sun-a", dayId: "sun", title: "Brunch", start: "12:00", roomId: ALL_ROOMS },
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

describe("day tabs", () => {
  it("keep the visible date number in their accessible name (WCAG 2.5.3, ARCH-SCHED-12)", () => {
    render(<ScheduleSection schedule={schedule} sectionId="s1" />);
    expect(screen.getAllByRole("tab").map((t) => t.getAttribute("aria-label"))).toEqual(["Friday 27", "Saturday 28", "Sunday 29"]);
    // The tab's visible text is "28" + "SAT": both are covered by the name.
    expect(screen.getByRole("tab", { name: "Saturday 28" })).toHaveTextContent("28SAT");
  });

  it("session cards are buttons holding no headings, paragraphs or divs (phrasing content only, ARCH-SCHED-13)", () => {
    render(<ScheduleSection schedule={schedule} sectionId="s1" />);
    const card = screen.getByRole("button", { name: /Hear it/ });
    expect(card.querySelector("h1,h2,h3,h4,h5,h6,p,div")).toBeNull();
    expect(card).toHaveTextContent("Hear it");
  });

  it("are a tablist whose tabs control one labelled tabpanel, with a roving tabindex", () => {
    render(<ScheduleSection schedule={schedule} sectionId="s1" />);
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((t) => t.getAttribute("tabindex"))).toEqual(["-1", "0", "-1"]); // today (Saturday) is selected
    const panel = screen.getByRole("tabpanel");
    for (const tab of tabs) expect(tab).toHaveAttribute("aria-controls", panel.id);
    expect(panel).toHaveAttribute("aria-labelledby", screen.getByRole("tab", { name: /^Saturday/ }).id);
    expect(within(panel).getByRole("button", { name: /Hear it/ })).toBeInTheDocument();
    // The tabs and the panel are distinct elements, the panel holds the day's cards.
    expect(panel).not.toContainElement(tabs[0] ?? null);
  });

  it("move with the arrow keys (wrapping), Home and End, selecting and focusing the tab", async () => {
    const user = userEvent.setup();
    render(<ScheduleSection schedule={schedule} sectionId="s1" />);
    const fri = screen.getByRole("tab", { name: /^Friday/ });
    const sat = screen.getByRole("tab", { name: /^Saturday/ });
    const sun = screen.getByRole("tab", { name: /^Sunday/ });
    act(() => { sat.focus(); });

    await user.keyboard("{ArrowRight}");
    expect(sun).toHaveFocus();
    expect(sun).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel")).toHaveAttribute("aria-labelledby", sun.id);
    expect(screen.getByRole("button", { name: /Brunch/ })).toBeInTheDocument();

    await user.keyboard("{ArrowRight}"); // wraps to the first
    expect(fri).toHaveFocus();
    expect(fri).toHaveAttribute("aria-selected", "true");

    await user.keyboard("{ArrowLeft}"); // wraps to the last
    expect(sun).toHaveFocus();

    await user.keyboard("{Home}");
    expect(fri).toHaveFocus();
    await user.keyboard("{End}");
    expect(sun).toHaveFocus();
    expect(sun).toHaveAttribute("tabindex", "0");
    expect(fri).toHaveAttribute("tabindex", "-1");
  });

  it("are not rendered for a one-day schedule, which has no tabpanel either", () => {
    render(<ScheduleSection schedule={{ ...schedule, days: schedule.days.slice(1, 2) }} sectionId="s1" />);
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    expect(screen.queryByRole("tabpanel")).not.toBeInTheDocument();
  });
});

describe("filter dropdowns", () => {
  it("open and navigate from the keyboard, choose with Enter and give focus back to the trigger", async () => {
    const user = userEvent.setup();
    render(<ScheduleSection schedule={schedule} sectionId="s1" />);
    const level = screen.getByRole("combobox", { name: "Level: All levels" });
    act(() => { level.focus(); });

    await user.keyboard("{ArrowDown}");
    expect(level).toHaveAttribute("aria-expanded", "true");
    const list = screen.getByRole("listbox", { name: "Level" });
    expect(level).toHaveAttribute("aria-controls", list.id);
    expect(within(list).getAllByRole("option").map((o) => o.textContent)).toEqual(["All levels", "Open level", "Intermediate", "Advanced"]);

    // The current choice ("All levels") is highlighted; arrow down moves through the options.
    await user.keyboard("{ArrowDown}{ArrowDown}");
    await user.keyboard("{Enter}");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(level).toHaveFocus();
    // The trigger's name keeps the label and now states the choice.
    expect(level).toHaveAccessibleName("Level: Intermediate");
    expect(screen.getByRole("button", { name: /Spins/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Hear it/ })).not.toBeInTheDocument();
  });

  it("support Home / End, Escape (closes and keeps the choice) and type-ahead", async () => {
    const user = userEvent.setup();
    render(<ScheduleSection schedule={schedule} sectionId="s1" />);
    const level = screen.getByRole("combobox", { name: /^Level/ });
    act(() => { level.focus(); });

    await user.keyboard("{Enter}");
    await user.keyboard("{End}");
    expect(screen.getByRole("option", { name: "Advanced" })).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(level).toHaveAccessibleName("Level: All levels");
    expect(level).toHaveFocus();

    await user.keyboard("{Enter}");
    await user.keyboard("o"); // type-ahead → "Open level"
    await user.keyboard("{Enter}");
    expect(level).toHaveAccessibleName("Level: Open level");
  });

  it("choosing 'All' again clears the filter", async () => {
    const user = userEvent.setup();
    render(<ScheduleSection schedule={schedule} sectionId="s1" />);
    const category = screen.getByRole("combobox", { name: /^Category/ });
    act(() => { category.focus(); });
    await user.keyboard("{Enter}");
    await user.keyboard("{ArrowDown}");
    await user.keyboard("{Enter}"); // All categories → Workshop
    expect(category).toHaveAccessibleName("Category: Workshop");
    await user.keyboard("{Enter}");
    await user.keyboard("{Home}");
    await user.keyboard("{Enter}");
    expect(category).toHaveAccessibleName("Category: All categories");
  });

  it("have no axe violations, closed or open", async () => {
    const user = userEvent.setup();
    const { container } = render(<ScheduleSection schedule={schedule} sectionId="s1" />);
    expect(await axe(container)).toHaveNoViolations();
    act(() => { screen.getByRole("combobox", { name: /^Level/ }).focus(); });
    await user.keyboard("{Enter}");
    // Open: the listbox and options pass; base-ui's own unnamed focus-guard spans (aria-command-name; a library internal) are left out.
    expect(await axe(container, { rules: { "aria-command-name": { enabled: false } } })).toHaveNoViolations();
  });
});

describe("session cards", () => {
  it("name the room, the level and the category as well as the title, artists and time", () => {
    render(<ScheduleSection schedule={schedule} sectionId="s1" />);
    expect(screen.getByRole("button", { name: "Hear it, with Jaden, 10:00-11:00, Room 1, Open level, Workshop" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Spins, with Lisa, 10:00-11:00, Room 2, Intermediate, Workshop" })).toBeInTheDocument();
  });

  it("name a team session's team, which the card otherwise shows only as colours and an emblem (ARCH-SCHED-7a)", () => {
    const withTeam = toSchedule({
      days: [{ id: "sat", label: "Saturday", date: "2026-11-28" }],
      rooms: [{ id: "r1", name: "Room 1" }],
      teams: [{ id: "red", name: "Red", fullName: "Red Team", color: "#B91C1C", emblem: "https://cdn.test/red.webp" }],
      sessions: [{ id: "battle", dayId: "sat", title: "Battle", start: "18:00", roomId: "r1", teamId: "red" }],
    });
    render(<ScheduleSection schedule={withTeam} sectionId="s1" />);
    expect(screen.getByRole("button", { name: "Battle, 18:00, Red Team" })).toBeInTheDocument();
  });

  it("say when a session is in my schedule (the bookmark icon is decorative, ARCH-SCHED-9a)", () => {
    localStorage.setItem(scheduleBookmarksKey("s1"), JSON.stringify(["sat-a"]));
    render(<ScheduleSection schedule={schedule} sectionId="s1" />);
    const hear = screen.getByRole("button", { name: "Hear it, with Jaden, 10:00-11:00, Room 1, Open level, Workshop, in my schedule" });
    expect(hear).not.toHaveAttribute("aria-pressed");
    expect(screen.getByRole("button", { name: "Spins, with Lisa, 10:00-11:00, Room 2, Intermediate, Workshop" })).toBeInTheDocument();
  });
});
