import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";
import "vitest-axe/extend-expect";
import ScheduleSection from "../ScheduleSection";
import { SCHEDULE_TUTORIAL_KEY } from "../ScheduleTutorial";
import { AppHeader } from "@/components/public/navigation/AppHeader";
import { HeaderActionsSlotProvider } from "@/components/public/navigation/header-actions-slot";
import { toSchedule } from "@/lib/public/schedule";

const schedule = toSchedule({
  days: [{ id: "sat", label: "Saturday", date: "2026-11-28" }],
  rooms: [{ id: "r1", name: "Room 1" }],
  categories: [{ id: "ws", label: "Workshop", color: "#4B36A0" }],
  sessions: [{ id: "a", dayId: "sat", title: "Hear it", artists: "Jaden", start: "10:00", roomId: "r1", categoryId: "ws" }],
});

function Header({ tutorial = true, bookmarks = true }: { tutorial?: boolean; bookmarks?: boolean }) {
  return (
    <MemoryRouter>
      <HeaderActionsSlotProvider available>
        <AppHeader backgroundColor="#000" textColor="#fff" title="Fest" />
        <ScheduleSection schedule={{ ...schedule, enableBookmarks: bookmarks }} sectionId="s1" tutorial={tutorial} />
      </HeaderActionsSlotProvider>
    </MemoryRouter>
  );
}

beforeEach(() => {
  localStorage.clear();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Schedule first-visit tutorial", () => {
  it("opens after mount on the first visit, with the header copy, and is axe clean", async () => {
    const { container } = render(<Header />);
    const dialog = await screen.findByRole("dialog", { name: "Plan your schedule!" });
    expect(dialog).toHaveTextContent("Tap the bookmark in the header, then tap sessions to save them.");
    expect(dialog).toHaveTextContent("Tap the eye to show just your bookmarked sessions.");
    expect(dialog).toHaveTextContent("Use “Share my schedule” to post it as an Instagram story.");
    expect(await axe(dialog)).toHaveNoViolations();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("is not in the server-rendered markup (opens only after mount)", async () => {
    const { renderToString } = await import("react-dom/server");
    const html = renderToString(<Header />);
    expect(html).not.toContain("Plan your schedule!");
  });

  it("is dismissed with “Got it!” and then never shown again", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<Header />);
    await user.click(await screen.findByRole("button", { name: "Got it!" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(localStorage.getItem(SCHEDULE_TUTORIAL_KEY)).not.toBeNull();
    unmount();
    render(<Header />);
    expect(await screen.findByRole("button", { name: "Show my schedule only" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("closes with Escape and counts as seen", async () => {
    const user = userEvent.setup();
    render(<Header />);
    await screen.findByRole("dialog");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(localStorage.getItem(SCHEDULE_TUTORIAL_KEY)).not.toBeNull();
  });

  it("stays out of the editor preview (tutorial off) and when bookmarks are off", async () => {
    const { unmount } = render(<Header tutorial={false} />);
    expect(await screen.findByRole("button", { name: "Edit bookmarks" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    unmount();
    render(<Header bookmarks={false} />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("points at the section's own controls when the page has no app header", async () => {
    render(<ScheduleSection schedule={schedule} sectionId="s1" tutorial />);
    const dialog = await screen.findByRole("dialog", { name: "Plan your schedule!" });
    expect(dialog).toHaveTextContent("Open a session and tap “Add to my schedule” to save it.");
    expect(dialog).toHaveTextContent("Tap “My schedule” above the schedule");
    expect(dialog).not.toHaveTextContent("header");
  });

  it("does not open when storage is unreadable, and does not repeat when it cannot be written", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("localStorage", { getItem: () => { throw new Error("denied"); }, setItem: () => undefined });
    const { unmount } = render(<ScheduleSection schedule={schedule} sectionId="s1" tutorial />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    unmount();
    vi.unstubAllGlobals();

    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => { throw new Error("quota"); } });
    const second = render(<ScheduleSection schedule={schedule} sectionId="s1" tutorial />);
    await user.click(await screen.findByRole("button", { name: "Got it!" }));
    second.unmount();
    render(<ScheduleSection schedule={schedule} sectionId="s1" tutorial />);
    expect(await screen.findByRole("button", { name: "Share my schedule" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
