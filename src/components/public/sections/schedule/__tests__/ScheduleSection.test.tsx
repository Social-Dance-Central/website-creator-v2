import { render, screen, waitFor, within } from "@testing-library/react";
import { act } from "react";
import { renderToString } from "react-dom/server";
import { hydrateRoot } from "react-dom/client";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";
import "vitest-axe/extend-expect";
import ScheduleSection from "../ScheduleSection";
import { scheduleBookmarksKey } from "@/hooks/public/use-schedule-bookmarks";
import { attendeeAccountKey } from "@/lib/public/attendee-account-store";
import { ALL_ROOMS, toSchedule } from "@/lib/public/schedule";
import { renderStoryImage } from "@/lib/public/schedule-share-image";
import type * as ShareImage from "@/lib/public/schedule-share-image";
import type * as Canvas from "@/lib/public/schedule-canvas";
import { CanvasError } from "@/lib/public/schedule-canvas";

// jsdom has no canvas: stub the painter, keep the pure layout helpers real.
vi.mock("@/lib/public/schedule-share-image", async (importOriginal) => ({
  ...(await importOriginal<typeof ShareImage>()),
  renderStoryImage: vi.fn(() => Promise.resolve(new Blob(["png"], { type: "image/png" }))),
}));
vi.mock("@/lib/public/schedule-canvas", async (importOriginal) => ({
  ...(await importOriginal<typeof Canvas>()),
  readCanvasTheme: vi.fn(() => ({ background: "#000", gradientEnd: "#111", glow: "#0ff", card: "#111", text: "#fff", cardText: "#eee", muted: "#999", accent: "#f0f", primary: "#0a84ff", headingFont: "H", bodyFont: "B" })),
  resolveCssColor: vi.fn((_root: HTMLElement, color: string) => color),
}));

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
  levels: [
    { id: "open", label: "Open level", color: "#15803D" },
    { id: "inter", label: "Intermediate" },
  ],
  sessions: [
    { id: "fri-party", dayId: "fri", title: "Neon Party", artists: "DJ Kim", start: "22:00", roomId: ALL_ROOMS, categoryId: "party" },
    { id: "sat-a", dayId: "sat", title: "Hear it", artists: "Jaden", start: "10:00", end: "11:00", roomId: "r1", categoryId: "ws", levelId: "open", track: "Musicality", description: "<p>Listen closely.</p>" },
    { id: "sat-b", dayId: "sat", title: "Spins", artists: "Lisa & Annika", start: "10:00", end: "11:00", roomId: "r2", categoryId: "ws", levelId: "inter" },
  ],
});

/** Opens a select from the keyboard (Enter on the focused trigger): deterministic in jsdom, where a pointer press-and-release can close the popup again. */
async function openSelect(user: ReturnType<typeof userEvent.setup>, trigger: HTMLElement) {
  act(() => { trigger.focus(); });
  await user.keyboard("{Enter}");
}

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 28, 12));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("ScheduleSection", () => {
  it("opens on today's festival day; rows size to their cards, each card names its room", () => {
    render(<ScheduleSection schedule={schedule} sectionId="s1" />);
    expect(screen.getByRole("tab", { name: /^Saturday/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Musicality")).toBeInTheDocument();
    // Row time, plus each card's own time (cards show it below 3 columns, like the app).
    expect(screen.getAllByText("10:00-11:00")).toHaveLength(3);
    const card = screen.getByRole("button", { name: /Spins, with Lisa & Annika, 10:00-11:00/ });
    expect(card).toHaveStyle({ backgroundColor: "#4B36A0" });
    // Two sessions → two equal columns, in room order, each card labelled with its room.
    const row = card.closest("[data-schedule-row-cols]");
    expect(row).toHaveAttribute("data-schedule-row-cols", "2");
    expect([...row!.querySelectorAll("[data-session-room]")].map((r) => r.textContent)).toEqual(["Room 1", "Room 2"]);
  });

  it("gives a lone session the full row and three sessions a third each", () => {
    const three = toSchedule({
      days: [{ id: "d", label: "Day" }],
      rooms: [{ id: "r1", name: "Room 1" }, { id: "r2", name: "Room 2" }, { id: "r3", name: "Room 3" }],
      sessions: [
        { id: "solo", dayId: "d", title: "Solo", artists: "", start: "09:00", roomId: "r1" },
        { id: "c", dayId: "d", title: "Third", artists: "", start: "10:00", roomId: "r3" },
        { id: "a", dayId: "d", title: "First", artists: "", start: "10:00", roomId: "r1" },
        { id: "b", dayId: "d", title: "Second", artists: "", start: "10:00", roomId: "r2" },
      ],
    });
    render(<ScheduleSection schedule={three} sectionId="s1" />);
    const solo = screen.getByRole("button", { name: /Solo/ }).closest("[data-schedule-row-cols]");
    expect(solo).toHaveAttribute("data-schedule-row-cols", "1");
    const trio = screen.getByRole("button", { name: /First/ }).closest("[data-schedule-row-cols]");
    expect(trio).toHaveAttribute("data-schedule-row-cols", "3");
    expect([...trio!.querySelectorAll("[data-schedule-session]")].map((c) => c.getAttribute("data-schedule-session"))).toEqual(["a", "b", "c"]);
  });

  it("puts the artists over the title; a session with no artist has its title over its own subtitle", () => {
    const day = toSchedule({
      days: [{ id: "d", label: "Day" }],
      rooms: [{ id: "r1", name: "Room 1" }, { id: "r2", name: "Room 2" }, { id: "r3", name: "Room 3" }],
      sessions: [
        { id: "with", dayId: "d", title: "Boost", artists: "Aaron", start: "10:00", roomId: "r1" },
        { id: "bare", dayId: "d", title: "Opening", artists: "", start: "10:00", roomId: "r2" },
        { id: "none", dayId: "d", title: "Open practice", artists: "Left over", noArtist: true, subtitle: "Bring water", start: "10:00", roomId: "r3" },
      ],
    });
    render(<ScheduleSection schedule={day} sectionId="s1" />);
    // Heading (bold) and subtitle lines of a card, in order.
    const lines = (name: RegExp) => [...screen.getByRole("button", { name }).querySelectorAll(".line-clamp-2, .line-clamp-3")]
      .map((el) => [el.textContent, el.classList.contains("font-bold")]);
    expect(lines(/^Boost, with Aaron/)).toEqual([["Aaron", true], ["Boost", false]]);
    expect(lines(/^Opening/)).toEqual([["Opening", true]]);
    expect(lines(/^Open practice, Bring water, 10:00/)).toEqual([["Open practice", true], ["Bring water", false]]);
  });

  it("puts a workshop starting a little later beside the running one, its card pushed down by the gap and shortened by its earlier end", () => {
    const staggered = toSchedule({
      days: [{ id: "d", label: "Day" }],
      rooms: [{ id: "r1", name: "Room 1" }, { id: "r2", name: "Room 2" }, { id: "r3", name: "Room 3" }],
      sessions: [
        { id: "a", dayId: "d", title: "First", artists: "", start: "10:00", end: "11:30", roomId: "r1" },
        { id: "b", dayId: "d", title: "Second", artists: "", start: "10:15", end: "11:45", roomId: "r2" },
        { id: "c", dayId: "d", title: "Third", artists: "", start: "10:25", end: "11:00", roomId: "r3" },
        { id: "late", dayId: "d", title: "Later", artists: "", start: "10:31", end: "12:00", roomId: "r1" },
      ],
    });
    render(<ScheduleSection schedule={staggered} sectionId="s1" />);
    const first = screen.getByRole("button", { name: /First/ });
    const row = first.closest("[data-schedule-row-cols]")!;
    expect(row).toHaveAttribute("data-schedule-row-cols", "3");
    // The block on top shows its span (first start to latest end); the two later cards are offset
    // 2px per minute and carry their own start time in the gap above them.
    expect(within(row.parentElement as HTMLElement).getByText("10:00-11:45")).toBeInTheDocument();
    expect(first.parentElement).not.toHaveAttribute("data-schedule-offset-min");
    expect(first.parentElement!.querySelector("[data-schedule-start-label]")).toBeNull();
    expect([...row.querySelectorAll("[data-schedule-start-label]")].map((l) => l.textContent)).toEqual(["10:15", "10:25"]);
    const second = screen.getByRole("button", { name: /Second/ }).parentElement!;
    expect(second).toHaveAttribute("data-schedule-offset-min", "15");
    expect(second).toHaveStyle({ paddingTop: "30px" });
    const third = screen.getByRole("button", { name: /Third/ }).parentElement!;
    expect(third).toHaveStyle({ paddingTop: "50px" });
    // Bottoms follow the ends: 11:45 is the latest, so 11:30 stops 30px and 11:00 90px short of it.
    expect(first.parentElement).toHaveAttribute("data-schedule-end-gap-min", "15");
    expect(first.parentElement).toHaveStyle({ paddingBottom: "30px" });
    expect(second).not.toHaveAttribute("data-schedule-end-gap-min");
    expect(third).toHaveAttribute("data-schedule-end-gap-min", "45");
    expect(third).toHaveStyle({ paddingBottom: "90px" });
    // Even at three columns each card prints its own time, since they differ.
    expect(within(row as HTMLElement).getByText("10:15-11:45")).toBeInTheDocument();
    expect(within(row as HTMLElement).getByText("10:25-11:00")).toBeInTheDocument();
    // The same-start Saturday pair in the main fixture shares an end → no bottom gap (see the first test).
    // 31 minutes later is a new row (30 would still share it).
    expect(screen.getByRole("button", { name: /Later/ }).closest("[data-schedule-row-cols]"))
      .toHaveAttribute("data-schedule-row-cols", "1");
  });

  it("chains overlapping staggered rows into one block: one time span on top, a small start time on every card but the first", () => {
    const bb = toSchedule({
      days: [{ id: "d", label: "Friday" }],
      rooms: [{ id: "r1", name: "Room 1" }, { id: "r2", name: "Room 2" }],
      sessions: [
        { id: "boost", dayId: "d", title: "Boost", artists: "Aaron", start: "18:00", end: "19:00", roomId: "r2" },
        { id: "dance", dayId: "d", title: "Add Dance", artists: "Diego", start: "18:30", end: "19:30", roomId: "r1" },
        { id: "move", dayId: "d", title: "Movement", artists: "Ale", start: "19:15", end: "20:45", roomId: "r2" },
        { id: "touch", dayId: "d", title: "Touch", artists: "Lisa", start: "19:45", end: "20:45", roomId: "r1" },
        { id: "rumble", dayId: "d", title: "Rumble", artists: "Mads", start: "21:00", end: "22:00", roomId: "r1" },
      ],
    });
    render(<ScheduleSection schedule={bb} sectionId="s1" />);
    const block = screen.getByRole("button", { name: /Boost/ }).closest("[data-schedule-block]")!;
    expect(block).toHaveAttribute("data-schedule-block", "2");
    expect(within(block as HTMLElement).getByText("18:00-20:45")).toBeInTheDocument();
    expect([...block.querySelectorAll("[data-schedule-start-label]")].map((l) => l.textContent)).toEqual(["18:30", "19:45", "19:15"]); // room order: Room 1 then Room 2 per row
    // The second row rises by the 15-min overlap (2px/min) and is shifted down by the 20px label band.
    const second = screen.getByRole("button", { name: /Movement/ }).closest("[data-schedule-row-cols]")!;
    expect(second).toHaveAttribute("data-schedule-row-rise-min", "15");
    expect(second).toHaveStyle({ marginTop: "-30px" });
    expect(screen.getByRole("button", { name: /Movement/ }).parentElement).toHaveStyle({ paddingTop: "20px" });
    expect(screen.getByRole("button", { name: /Touch/ }).parentElement).toHaveStyle({ paddingTop: "80px" });
    // A clean break → its own block, with the plain time and no small labels.
    const rumble = screen.getByRole("button", { name: /Rumble/ }).closest("[data-schedule-block]")!;
    expect(rumble).toHaveAttribute("data-schedule-block", "1");
    expect(within(rumble as HTMLElement).getAllByText("21:00-22:00").length).toBeGreaterThan(0); // block time + the card's own
    expect(rumble.querySelector("[data-schedule-start-label]")).toBeNull();
  });

  it("switches day; an all-rooms session spans the grid", async () => {
    const user = userEvent.setup();
    render(<ScheduleSection schedule={schedule} sectionId="s1" />);
    await user.click(screen.getByRole("tab", { name: /^Friday/ }));
    const card = screen.getByRole("button", { name: /Neon Party/ });
    expect(card.closest("[data-schedule-row-cols]")).toHaveAttribute("data-schedule-row-cols", "1");
    expect(within(card).queryByText("Main Room")).toBeNull();
    expect(screen.queryByText("Hear it")).not.toBeInTheDocument();
  });

  it("shows the legend without hidden categories", () => {
    render(<ScheduleSection schedule={schedule} sectionId="s1" />);
    const legend = document.querySelector("[data-schedule-legend]") as HTMLElement;
    expect(within(legend).getByText("Workshop")).toBeInTheDocument();
    expect(within(legend).getByText("Party")).toBeInTheDocument();
    expect(within(legend).queryByText("Special Event")).not.toBeInTheDocument();
  });

  it("shows each session's level as a badge, coloured when the level has a colour", () => {
    render(<ScheduleSection schedule={schedule} sectionId="s1" />);
    const hearIt = screen.getByRole("button", { name: /Hear it/ });
    const badge = hearIt.querySelector("[data-session-level]") as HTMLElement;
    expect(badge).toHaveTextContent("Open level");
    expect(badge).toHaveStyle({ backgroundColor: "#15803D" });
    // No colour → a translucent badge in the card's ink, no inline background.
    const spins = screen.getByRole("button", { name: /Spins/ }).querySelector("[data-session-level]") as HTMLElement;
    expect(spins).toHaveTextContent("Intermediate");
    expect(spins.style.backgroundColor).toBe("");
    // The category/type tag sits next to the level (every card, level or not).
    expect(hearIt.querySelector("[data-session-category]")).toHaveTextContent("Workshop");
    expect(screen.getByRole("button", { name: /Spins/ }).querySelector("[data-session-category]")).toHaveTextContent("Workshop");
  });

  it("filters the day by level and by category with in-app dropdowns, with an empty state when nothing matches", async () => {
    const user = userEvent.setup();
    render(<ScheduleSection schedule={schedule} sectionId="s1" />);
    const level = screen.getByRole("combobox", { name: /Level/ });
    const category = screen.getByRole("combobox", { name: /Category/ });
    expect(level).toHaveTextContent("All levels");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();

    // The list is an in-app listbox (no native picker); the trigger's name is "Level" + the choice.
    await openSelect(user, level);
    expect(level).toHaveAccessibleName("Level: All levels");
    expect(within(screen.getByRole("listbox", { name: "Level" })).getAllByRole("option").map((o) => o.textContent))
      .toEqual(["All levels", "Open level", "Intermediate"]);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    await openSelect(user, category);
    expect(within(screen.getByRole("listbox", { name: "Category" })).getAllByRole("option").map((o) => o.textContent))
      .toEqual(["All categories", "Workshop", "Party", "Special Event"]);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();

    await openSelect(user, level);
    await user.click(screen.getByRole("option", { name: "Intermediate" }));
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(level).toHaveTextContent("Intermediate");
    expect(level).toHaveAccessibleName("Level: Intermediate");
    expect(screen.getByRole("button", { name: /Spins/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Hear it/ })).not.toBeInTheDocument();

    await openSelect(user, category);
    await user.click(screen.getByRole("option", { name: "Party" }));
    expect(screen.getByText("No sessions match your filters")).toBeInTheDocument();
    // The legend stays even with nothing to show.
    expect(document.querySelector("[data-schedule-legend]")).not.toBeNull();
    // Filters survive a day switch and still apply there.
    await user.click(screen.getByRole("tab", { name: /^Friday/ }));
    expect(screen.getByText("No sessions match your filters")).toBeInTheDocument();
    await openSelect(user, level);
    await user.click(screen.getByRole("option", { name: "All levels" }));
    expect(screen.getByRole("button", { name: /Neon Party/ })).toBeInTheDocument();
  });

  it("applies the filters to my schedule too", async () => {
    localStorage.setItem(scheduleBookmarksKey("s1"), JSON.stringify(["sat-a", "sat-b"]));
    const user = userEvent.setup();
    render(<ScheduleSection schedule={schedule} sectionId="s1" />);
    await user.click(screen.getByRole("button", { name: /^My schedule/ }));
    expect(screen.getAllByRole("button", { name: /Hear it|Spins/ })).toHaveLength(2);
    await openSelect(user, screen.getByRole("combobox", { name: /Level/ }));
    await user.click(screen.getByRole("option", { name: "Open level" }));
    expect(screen.getByRole("button", { name: /Hear it/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Spins/ })).not.toBeInTheDocument();
  });

  it("hides the filter row when turned off, and the level dropdown without levels", () => {
    const { unmount } = render(<ScheduleSection schedule={{ ...schedule, showFilters: false }} sectionId="s1" />);
    expect(document.querySelector("[data-schedule-filters]")).toBeNull();
    unmount();
    render(<ScheduleSection schedule={{ ...schedule, levels: [] }} sectionId="s1" />);
    expect(screen.queryByRole("combobox", { name: /Level/ })).not.toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: /Category/ })).toBeInTheDocument();
  });

  it("opens a session popup and bookmarks it on the device", async () => {
    const user = userEvent.setup();
    render(<ScheduleSection schedule={schedule} sectionId="s1" />);
    await user.click(screen.getByRole("button", { name: /Hear it/ }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Workshop · Musicality")).toBeInTheDocument();
    expect(within(dialog).getByText("Open level")).toHaveAttribute("data-session-level", "open");
    expect(within(dialog).getByText("Listen closely.")).toBeInTheDocument();
    expect(within(dialog).getByText("Room 1")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: /Add to my schedule/ }));
    expect(JSON.parse(localStorage.getItem(scheduleBookmarksKey("s1")) ?? "[]")).toEqual(["sat-a"]);
    expect(within(dialog).getByRole("button", { name: /Remove from my schedule/ })).toBeInTheDocument();
  });

  it("draws the bookmarked button as an outline in the dialog's text colour, never a fill with button ink", async () => {
    // The theme's --secondary can be as pale as the card while its ink (--secondary-foreground =
    // button text) is white: the old secondary fill made "Remove from my schedule" unreadable.
    const user = userEvent.setup();
    render(<ScheduleSection schedule={schedule} sectionId="s1" />);
    await user.click(screen.getByRole("button", { name: /Hear it/ }));
    const dialog = await screen.findByRole("dialog");
    const add = within(dialog).getByRole("button", { name: /Add to my schedule/ });
    expect(add).toHaveClass("text-base");
    await user.click(add);
    const remove = within(dialog).getByRole("button", { name: /Remove from my schedule/ });
    expect(remove).toHaveAttribute("data-bookmarked", "true");
    expect(remove).toHaveClass("text-foreground", "border-current", "bg-transparent", "text-base");
    expect(remove.className).not.toMatch(/\bbg-(chrome-secondary|chrome-accent|primary|secondary)\b/);
    expect(remove.className).not.toMatch(/\btext-(chrome-secondary-ink|primary-foreground|secondary-foreground|white)\b/);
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
    await user.click(screen.getByRole("button", { name: /^My schedule/ }));
    expect(screen.getByText("My Saturday")).toBeInTheDocument();
    expect(screen.getByText("10:00-11:00 · Room 2")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Hear it/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: /^Friday/ }));
    expect(screen.getByText(/No bookmarks for Friday yet/)).toBeInTheDocument();
  });

  it("counts only bookmarks whose session still exists on the My schedule pill", async () => {
    localStorage.setItem(scheduleBookmarksKey("s1"), JSON.stringify(["sat-b", "deleted-1", "deleted-2"]));
    render(<ScheduleSection schedule={schedule} sectionId="s1" />);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /^My schedule/ })).toHaveTextContent(/^My schedule1 \(1 bookmarked\)$/);
    });
  });

  it("names the My schedule pill's count like the header button: \"(3 bookmarked)\", not a bare number", async () => {
    localStorage.setItem(scheduleBookmarksKey("s1"), JSON.stringify(["sat-a", "sat-b"]));
    render(<ScheduleSection schedule={schedule} sectionId="s1" />);
    const pill = await screen.findByRole("button", { name: "My schedule (2 bookmarked)" });
    // The visible badge stays a bare number, hidden from the accessible name.
    const badge = [...pill.querySelectorAll("span")].find((span) => span.textContent === "2");
    expect(badge).toHaveAttribute("aria-hidden");
  });

  it("always offers sharing at the top, above the day tabs; with nothing bookmarked the dialog says so", async () => {
    const user = userEvent.setup();
    render(
      <div data-theme-root>
        <ScheduleSection schedule={schedule} sectionId="s1" />
      </div>,
    );
    const share = screen.getByRole("button", { name: "Share my schedule" });
    const tabs = screen.getByRole("tablist", { name: "Festival day" });
    expect(share.compareDocumentPosition(tabs) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await user.click(share);
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/haven't bookmarked any sessions yet/)).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Create image" })).toBeDisabled();
  });

  it("creates a story image of my schedule with my name, then offers the download", async () => {
    localStorage.setItem(scheduleBookmarksKey("s1"), JSON.stringify(["sat-b", "fri-party"]));
    URL.createObjectURL = vi.fn(() => "blob:story");
    URL.revokeObjectURL = vi.fn();
    const user = userEvent.setup();
    render(
      <div data-theme-root>
        <ScheduleSection
          schedule={schedule}
          sectionId="s1"
          shareEyebrow="BCR 2026"
          shareImages={{ background: "https://cdn.test/hero.webp" }}
        />
      </div>,
    );
    await user.click(screen.getByRole("button", { name: "Share my schedule" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/2 sessions as an Instagram story image/)).toBeInTheDocument();
    await user.type(within(dialog).getByRole("textbox", { name: "Your name" }), "Ana");
    await user.click(within(dialog).getByRole("button", { name: "Create image" }));

    expect(renderStoryImage).toHaveBeenCalledWith(expect.objectContaining({
      title: "ANA'S SCHEDULE",
      eyebrow: "BCR 2026",
      days: [
        expect.objectContaining({ sessions: [expect.objectContaining({ id: "fri-party" })] }),
        expect.objectContaining({ sessions: [expect.objectContaining({ id: "sat-b" })] }),
      ],
      team: undefined,
    }), document, expect.objectContaining({ background: "https://cdn.test/hero.webp" }));
    // No teams on this schedule (Teams & scores off): no team picker.
    expect(within(dialog).queryByRole("radiogroup", { name: "Your team" })).not.toBeInTheDocument();
    expect(await within(dialog).findByAltText("ANA'S SCHEDULE preview")).toHaveAttribute("src", "blob:story");
    // jsdom has no Web Share API: download only.
    expect(within(dialog).queryByRole("button", { name: "Share" })).not.toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Download" })).toBeInTheDocument();
    expect(localStorage.getItem("schedule-share-name")).toBe("Ana");
  });

  it("prefills \"Your name\" with the signed-in attendee's account name (Accounts plugin)", async () => {
    localStorage.setItem(scheduleBookmarksKey("s1"), JSON.stringify(["sat-b"]));
    localStorage.setItem("schedule-share-name", "Elewho???");
    const backend = { url: "https://fest.supabase.co", anonKey: "anon" };
    localStorage.setItem(attendeeAccountKey(backend), JSON.stringify({ userId: "u1", email: "ana@example.com", displayName: "  Ana María " }));
    const user = userEvent.setup();
    const { unmount } = render(<ScheduleSection schedule={schedule} sectionId="s1" accountBackend={backend} />);
    await user.click(screen.getByRole("button", { name: "Share my schedule" }));
    expect(within(await screen.findByRole("dialog")).getByRole("textbox", { name: "Your name" })).toHaveValue("Ana María");
    unmount();

    // Accounts off (no backend passed): the name typed last time, as before.
    render(<ScheduleSection schedule={schedule} sectionId="s1" />);
    await user.click(screen.getByRole("button", { name: "Share my schedule" }));
    expect(within(await screen.findByRole("dialog")).getByRole("textbox", { name: "Your name" })).toHaveValue("Elewho???");
  });

  it("keeps the last typed name when the signed-in account has no name yet", async () => {
    localStorage.setItem(scheduleBookmarksKey("s1"), JSON.stringify(["sat-b"]));
    localStorage.setItem("schedule-share-name", "Ana");
    const backend = { url: "https://fest.supabase.co", anonKey: "anon" };
    localStorage.setItem(attendeeAccountKey(backend), JSON.stringify({ userId: "u1", email: "ana@example.com", displayName: "" }));
    const user = userEvent.setup();
    render(<ScheduleSection schedule={schedule} sectionId="s1" accountBackend={backend} />);
    await user.click(screen.getByRole("button", { name: "Share my schedule" }));
    expect(within(await screen.findByRole("dialog")).getByRole("textbox", { name: "Your name" })).toHaveValue("Ana");
  });

  it("explains a canvas failure in the page's language, not with the English message", async () => {
    localStorage.setItem(scheduleBookmarksKey("s1"), JSON.stringify(["sat-b"]));
    vi.mocked(renderStoryImage).mockRejectedValueOnce(new CanvasError("canvas"));
    const user = userEvent.setup();
    render(<div data-theme-root><ScheduleSection schedule={schedule} sectionId="s1" /></div>);
    await user.click(screen.getByRole("button", { name: "Share my schedule" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByRole("textbox", { name: "Your name" }), "Ana");
    await user.click(within(dialog).getByRole("button", { name: "Create image" }));
    const alert = await within(dialog).findByRole("alert");
    expect(alert).toHaveTextContent("this browser can't draw images");
    expect(alert).not.toHaveTextContent("Canvas is not available");
  });

  it("draws the page logo on the story image (a stale schedule export_logo is ignored)", async () => {
    const user = userEvent.setup();
    localStorage.setItem(scheduleBookmarksKey("s1"), JSON.stringify(["sat-a"]));
    const withLogo = toSchedule({ days: [{ id: "sat", label: "Saturday" }], sessions: [{ id: "sat-a", dayId: "sat", title: "Hear it", artists: "", start: "10:00", roomId: ALL_ROOMS }], export_logo: "https://cdn.test/plain.png" } as Parameters<typeof toSchedule>[0]);
    URL.createObjectURL = vi.fn(() => "blob:story");
    URL.revokeObjectURL = vi.fn();
    render(
      <div data-theme-root>
        <ScheduleSection schedule={withLogo} sectionId="s1" shareImages={{ logo: "https://cdn.test/page.png", background: "https://cdn.test/hero.jpg" }} />
      </div>,
    );
    await user.click(screen.getByRole("button", { name: "Share my schedule" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByRole("textbox", { name: "Your name" }), "Ana");
    await user.click(within(dialog).getByRole("button", { name: "Create image" }));
    await waitFor(() => { expect(renderStoryImage).toHaveBeenCalled(); });
    expect(renderStoryImage).toHaveBeenCalledWith(expect.anything(), expect.anything(), expect.objectContaining({ logo: "https://cdn.test/page.png" }));
  });

  it("lets me pick my team for the image: its background, emblem and colour", async () => {
    const teamSchedule = toSchedule({
      days: [{ id: "sat", label: "Saturday" }],
      rooms: [{ id: "r1", name: "Room 1" }],
      teams: [
        { id: "red", name: "Red", fullName: "Red Team", color: "#B91C1C", emblem: "https://cdn.test/red.webp", background: "https://cdn.test/red-bg.webp" },
        { id: "blue", name: "Blue", color: "#1D4ED8" },
      ],
      sessions: [{ id: "s", dayId: "sat", title: "Practice", start: "16:15", roomId: "r1" }],
    });
    localStorage.setItem(scheduleBookmarksKey("s2"), JSON.stringify(["s"]));
    URL.createObjectURL = vi.fn(() => "blob:story");
    URL.revokeObjectURL = vi.fn();
    const user = userEvent.setup();
    render(
      <div data-theme-root>
        <ScheduleSection schedule={teamSchedule} sectionId="s2" shareImages={{ background: "https://cdn.test/hero.webp" }} />
      </div>,
    );
    await user.click(screen.getByRole("button", { name: "Share my schedule" }));
    const dialog = await screen.findByRole("dialog");
    const picker = within(dialog).getByRole("radiogroup", { name: "Your team" });
    expect(within(picker).getByRole("radio", { name: "No team" })).toHaveAttribute("aria-checked", "true");
    await user.click(within(picker).getByRole("radio", { name: "Red" }));
    await user.click(within(dialog).getByRole("button", { name: "Create image" }));

    expect(renderStoryImage).toHaveBeenLastCalledWith(
      expect.objectContaining({ team: { name: "Red Team", color: "#B91C1C" } }),
      document,
      expect.objectContaining({ background: "https://cdn.test/red-bg.webp", emblem: "https://cdn.test/red.webp" }),
    );
    expect(localStorage.getItem("schedule-share-team")).toBe("red");
  });

  it("names every team in the picker: the short name, else the full one, else \"Team n\"", async () => {
    const teamSchedule = toSchedule({
      days: [{ id: "sat", label: "Saturday" }],
      rooms: [{ id: "r1", name: "Room 1" }],
      teams: [{ id: "red", name: "", fullName: "Red Team" }, { id: "blue", name: "  " }],
      sessions: [{ id: "s", dayId: "sat", title: "Practice", start: "16:15", roomId: "r1" }],
    });
    localStorage.setItem(scheduleBookmarksKey("s4"), JSON.stringify(["s"]));
    const user = userEvent.setup();
    render(<div data-theme-root><ScheduleSection schedule={teamSchedule} sectionId="s4" /></div>);
    await user.click(screen.getByRole("button", { name: "Share my schedule" }));
    const picker = within(await screen.findByRole("dialog")).getByRole("radiogroup", { name: "Your team" });
    expect(within(picker).getAllByRole("radio").map((r) => r.textContent?.trim())).toEqual(["No team", "Red Team", "Team 2"]);
    expect(within(picker).getByRole("radio", { name: "Team 2" })).toBeInTheDocument();
  });

  it("team picker is a roving radio group: one tab stop, arrow keys move the choice", async () => {
    const teamSchedule = toSchedule({
      days: [{ id: "sat", label: "Saturday" }],
      rooms: [{ id: "r1", name: "Room 1" }],
      teams: [{ id: "red", name: "Red", color: "#B91C1C" }, { id: "blue", name: "Blue", color: "#1D4ED8" }],
      sessions: [{ id: "s", dayId: "sat", title: "Practice", start: "16:15", roomId: "r1" }],
    });
    localStorage.setItem(scheduleBookmarksKey("s3"), JSON.stringify(["s"]));
    localStorage.removeItem("schedule-share-team");
    const user = userEvent.setup();
    render(<div data-theme-root><ScheduleSection schedule={teamSchedule} sectionId="s3" /></div>);
    await user.click(screen.getByRole("button", { name: "Share my schedule" }));
    const dialog = await screen.findByRole("dialog");
    const picker = within(dialog).getByRole("radiogroup", { name: "Your team" });
    const radios = within(picker).getAllByRole("radio");
    expect(radios.map((r) => r.getAttribute("tabindex"))).toEqual(["0", "-1", "-1"]);
    // Let the dialog place its initial focus first (it lands on the name field).
    await waitFor(() => { expect(within(dialog).getByRole("textbox")).toHaveFocus(); });
    await user.click(within(picker).getByRole("radio", { name: "No team" }));
    await user.keyboard("{ArrowRight}");
    const red = within(picker).getByRole("radio", { name: "Red" });
    expect(red).toHaveAttribute("aria-checked", "true");
    expect(red).toHaveFocus();
    expect(red).toHaveAttribute("tabindex", "0");
    await user.keyboard("{ArrowDown}");
    expect(within(picker).getByRole("radio", { name: "Blue" })).toHaveFocus();
    await user.keyboard("{ArrowRight}"); // wraps to the first option
    expect(within(picker).getByRole("radio", { name: "No team" })).toHaveAttribute("aria-checked", "true");
    await user.keyboard("{End}");
    expect(within(picker).getByRole("radio", { name: "Blue" })).toHaveAttribute("aria-checked", "true");
    await user.keyboard("{ArrowUp}");
    expect(within(picker).getByRole("radio", { name: "Red" })).toHaveFocus();
    await user.keyboard("{Home}");
    expect(within(picker).getByRole("radio", { name: "No team" })).toHaveFocus();
  });

  it("hides bookmarks and legend when turned off", () => {
    render(
      <ScheduleSection schedule={{ ...schedule, enableBookmarks: false, showLegend: false }} sectionId="s1" />,
    );
    expect(screen.queryByRole("button", { name: /^My schedule/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Share my schedule" })).not.toBeInTheDocument();
    expect(document.querySelector("[data-schedule-legend]")).toBeNull();
  });

  const teamContent = {
    days: [{ id: "sat", label: "Saturday" }],
    rooms: [{ id: "r1", name: "Room 1" }],
    categories: [{ id: "tc", label: "Team class", color: "#B5410F" }],
    teams: [{
      id: "red",
      name: "Red",
      fullName: "Red Team",
      color: "#B91C1C",
      emblem: "https://cdn.test/red.webp",
      background: "https://cdn.test/red-bg.webp",
    }],
    sessions: [{ id: "s", dayId: "sat", title: "Team practice", artists: "Ana", start: "16:15", roomId: "r1", categoryId: "tc", teamId: "red" }],
  };

  it("draws a session's own background behind its card, overriding the team's", () => {
    const content = {
      days: [{ id: "sat", label: "Saturday" }],
      rooms: [{ id: "r1", name: "Room 1" }],
      categories: [{ id: "ev", label: "Event", color: "#B5410F" }],
      teams: [{ id: "red", name: "Red", fullName: "Red Team", color: "#B91C1C", background: "https://cdn.test/red-bg.webp" }],
      sessions: [
        { id: "party", dayId: "sat", title: "Neon Party", noArtist: true, start: "22:00", roomId: "r1", categoryId: "ev", teamId: "red", background: "https://cdn.test/neon-bg.webp" },
      ],
    };
    render(<ScheduleSection schedule={toSchedule(content)} sectionId="s1" />);
    const card = screen.getByRole("button", { name: /Neon Party/ });
    const imgs = Array.from(card.querySelectorAll("img"));
    // The session's own background is drawn; the team's is not.
    expect(imgs.some((i) => i.getAttribute("src")?.includes("neon-bg.webp"))).toBe(true);
    expect(imgs.some((i) => i.getAttribute("src")?.includes("red-bg.webp"))).toBe(false);
    // Session artwork is full-strength (no 35% team dimming) and white ink is used.
    const bg = imgs.find((i) => i.getAttribute("src")?.includes("neon-bg.webp"));
    expect(bg?.className).not.toContain("opacity-35");
    expect(within(card).getByText("Neon Party")).toHaveClass("text-white");
  });

  it("shows the session's own background in the popup header, overriding the team's", async () => {
    const user = userEvent.setup();
    const content = {
      days: [{ id: "sat", label: "Saturday" }],
      rooms: [{ id: "r1", name: "Room 1" }],
      categories: [{ id: "ev", label: "Event", color: "#B5410F" }],
      teams: [{ id: "red", name: "Red", fullName: "Red Team", color: "#B91C1C", background: "https://cdn.test/red-bg.webp" }],
      sessions: [
        { id: "party", dayId: "sat", title: "Neon Party", noArtist: true, start: "22:00", roomId: "r1", categoryId: "ev", teamId: "red", background: "https://cdn.test/neon-bg.webp" },
      ],
    };
    render(<ScheduleSection schedule={toSchedule(content)} sectionId="s1" />);
    await user.click(screen.getByRole("button", { name: /Neon Party/ }));
    const dialog = await screen.findByRole("dialog");
    const imgs = Array.from(dialog.querySelectorAll("img"));
    expect(imgs.some((i) => i.getAttribute("src")?.includes("neon-bg.webp"))).toBe(true);
    expect(imgs.some((i) => i.getAttribute("src")?.includes("red-bg.webp"))).toBe(false);
  });

  it("styles a team's session with the team, a halo and a pulsing emblem in the popup", async () => {
    const user = userEvent.setup();
    render(<ScheduleSection schedule={toSchedule(teamContent)} sectionId="s1" />);
    const card = screen.getByRole("button", { name: /Team practice/ });
    expect(card).toHaveAttribute("data-team", "red");
    expect(card).toHaveStyle({ borderColor: "#B91C1C" });
    expect(card.style.backgroundColor).toBe("");
    expect(card.style.boxShadow).toContain("color-mix");
    expect(within(card).getByAltText("Red Team emblem")).toBeInTheDocument();
    await user.click(card);
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Red Team")).toBeInTheDocument();
    expect(within(dialog).getByAltText("Red Team emblem")).toHaveClass("animate-neon-pulse");
  });

  it("shows artist photos half-body on cards and whole in the popup", async () => {
    const user = userEvent.setup();
    const withArtists = toSchedule({
      ...teamContent,
      artists: [
        { id: "ana", name: "Ana", photo: "https://cdn.test/ana.webp" },
        { id: "bo", name: "Bo", photo: "https://cdn.test/bo.webp", size: 150 },
      ],
      sessions: [{ id: "s", dayId: "sat", title: "Team practice", artists: "Ana & Bo", start: "16:15", roomId: "r1", categoryId: "tc", teamId: "red" }],
    });
    render(<ScheduleSection schedule={withArtists} sectionId="s1" />);
    const card = screen.getByRole("button", { name: /Team practice/ });
    // Artists replace the team emblem; each photo is laid out at twice the slot
    // height, top-aligned, so the slot shows the upper half of the body. The
    // artist's Photo size multiplies that height (Bo at 150% → 300%).
    expect(within(card).queryByAltText("Red Team emblem")).toBeNull();
    const photo = within(card).getByAltText("Ana");
    expect(photo).toHaveClass("top-0", "max-w-none");
    expect(photo).toHaveStyle({ height: "200%" });
    expect(photo.parentElement).toHaveClass("overflow-hidden");
    expect(within(card).getByAltText("Bo")).toHaveStyle({ height: "300%" });

    await user.click(card);
    const dialog = await screen.findByRole("dialog");
    // The popup keeps the relative sizes but normalises them so the largest
    // photo fills the band: Bo 100%, Ana 100/150.
    expect(within(dialog).getByAltText("Bo")).toHaveStyle({ height: "100%" });
    expect(within(dialog).getByAltText("Ana")).toHaveStyle({ height: "66.7%" });
  });

  it("hydrates the publish-time HTML (first day) without a mismatch, then opens on today's festival day", async () => {
    // Published before the festival: the prerender shows the first day (Friday)...
    vi.setSystemTime(new Date(2026, 9, 1, 12));
    const html = renderToString(<ScheduleSection schedule={schedule} sectionId="s1" />);
    expect(html).toContain("Neon Party");
    expect(html).not.toContain("Spins");
    // ...and a visitor opens it on festival day 2 (Saturday).
    vi.setSystemTime(new Date(2026, 10, 28, 12));
    const container = document.createElement("div");
    container.innerHTML = html;
    document.body.appendChild(container);
    const prerendered = container.firstElementChild;
    const recovered: unknown[] = [];
    const errors: unknown[][] = [];
    const errorSpy = vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => { errors.push(args); });
    let root: ReturnType<typeof hydrateRoot> | undefined;
    try {
      await act(async () => {
        root = hydrateRoot(container, <ScheduleSection schedule={schedule} sectionId="s1" />, {
          onRecoverableError: (error) => { recovered.push(error); },
        });
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    } finally {
      errorSpy.mockRestore();
    }
    expect(recovered).toEqual([]);
    expect(errors.map((args) => String(args[0])).filter((m) => /hydrat/i.test(m))).toEqual([]);
    // The prerendered markup was adopted (React replaces it on a failed hydration)...
    expect(prerendered?.isConnected).toBe(true);
    // ...and the day switched to today after mount.
    expect(within(container).getByRole("tab", { name: /^Saturday/ })).toHaveAttribute("aria-selected", "true");
    expect(within(container).getByText("Spins")).toBeInTheDocument();
    await act(async () => { root?.unmount(); });
    container.remove();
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
