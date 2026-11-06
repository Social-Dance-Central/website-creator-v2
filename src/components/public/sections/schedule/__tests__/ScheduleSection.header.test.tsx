import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";
import "vitest-axe/extend-expect";
import ScheduleSection from "../ScheduleSection";
import { AppHeader } from "@/components/public/navigation/AppHeader";
import { HeaderActionsSlotProvider } from "@/components/public/navigation/header-actions-slot";
import { scheduleBookmarksKey } from "@/hooks/public/use-schedule-bookmarks";
import { toSchedule } from "@/lib/public/schedule";

const schedule = toSchedule({
  days: [{ id: "sat", label: "Saturday", date: "2026-11-28" }],
  rooms: [{ id: "r1", name: "Room 1" }],
  categories: [{ id: "ws", label: "Workshop", color: "#4B36A0" }],
  sessions: [
    { id: "a", dayId: "sat", title: "Hear it", artists: "Jaden", start: "10:00", roomId: "r1", categoryId: "ws" },
    { id: "b", dayId: "sat", title: "Spins", artists: "Lisa", start: "11:00", roomId: "r1", categoryId: "ws" },
  ],
});

function Page({ enabled = true, bookmarks = true }: { enabled?: boolean; bookmarks?: boolean }) {
  return (
    <MemoryRouter>
      <HeaderActionsSlotProvider available={enabled}>
        <AppHeader backgroundColor="#000" textColor="#fff" title="Fest" />
        <main>
          <ScheduleSection schedule={{ ...schedule, enableBookmarks: bookmarks }} sectionId="s1" />
        </main>
      </HeaderActionsSlotProvider>
    </MemoryRouter>
  );
}

const FILTER = /^Show my schedule only/;
const EDIT = /^Edit bookmarks$/;

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 28, 12));
});
afterEach(() => {
  vi.useRealTimers();
});

describe("ScheduleSection with the app header controls", () => {
  it("puts the eye (my schedule) and bookmark (edit) buttons in the header, share stays at the top of the section", async () => {
    localStorage.setItem(scheduleBookmarksKey("s1"), JSON.stringify(["b"]));
    const user = userEvent.setup();
    const { container } = render(<Page />);

    const filter = await screen.findByRole("button", { name: "Show my schedule only (1 bookmarked)" });
    const edit = screen.getByRole("button", { name: "Edit bookmarks" });
    expect(filter.closest("[data-app-header]")).not.toBeNull();
    expect(edit.closest("[data-app-header]")).not.toBeNull();
    // No in-section toolbar pill.
    expect(screen.queryByRole("button", { name: /^My schedule/ })).not.toBeInTheDocument();
    const share = screen.getByRole("button", { name: "Share my schedule" });
    expect(share.closest("[data-app-header]")).toBeNull();
    expect(screen.getByRole("main")).toContainElement(share);
    await user.click(filter);
    expect(filter).toHaveAttribute("aria-pressed", "true");
    // One fixed label: the state is announced once, by aria-pressed (ARCH-SCHED-9b).
    expect(filter).toHaveAccessibleName("Show my schedule only (1 bookmarked)");
    expect(screen.getByText("My Saturday")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Hear it/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Spins/ })).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();

    await user.click(filter);
    expect(screen.getByRole("button", { name: /Hear it/ })).toBeInTheDocument();
  });

  it("edit mode: a tap bookmarks instead of opening the popup, unbookmarked cards are dimmed; modes are exclusive", async () => {
    localStorage.setItem(scheduleBookmarksKey("s1"), JSON.stringify(["b"]));
    const user = userEvent.setup();
    const { container } = render(<Page />);
    const edit = await screen.findByRole("button", { name: "Edit bookmarks" });
    const filter = screen.getByRole("button", { name: FILTER });

    await user.click(edit);
    expect(edit).toHaveAccessibleName("Edit bookmarks");
    expect(edit).toHaveAttribute("aria-pressed", "true");
    const hear = screen.getByRole("button", { name: /^Bookmark Hear it/ });
    const spins = screen.getByRole("button", { name: /^Bookmark Spins/ });
    expect(hear).toHaveAttribute("aria-pressed", "false");
    expect(spins).toHaveAttribute("aria-pressed", "true");
    expect(hear).toHaveClass("opacity-40");
    expect(spins).not.toHaveClass("opacity-40");
    // The bookmarked ring is always on bookmarked cards.
    expect(spins.style.boxShadow).toContain("var(--primary)");
    expect(await axe(container)).toHaveNoViolations();

    await user.click(hear);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(hear).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: FILTER })).toHaveAccessibleName("Show my schedule only (2 bookmarked)");
    expect(JSON.parse(localStorage.getItem(scheduleBookmarksKey("s1")) ?? "[]")).toEqual(["b", "a"]);
    await user.click(hear);
    expect(hear).toHaveAttribute("aria-pressed", "false");

    // Turning the filter on turns edit mode off (and the other way round).
    await user.click(filter);
    expect(edit).toHaveAttribute("aria-pressed", "false");
    expect(filter).toHaveAttribute("aria-pressed", "true");
    await user.click(edit);
    expect(filter).toHaveAttribute("aria-pressed", "false");
    expect(edit).toHaveAttribute("aria-pressed", "true");

    // Leaving edit mode: taps open the popup again, no dimming.
    await user.click(edit);
    expect(screen.getByRole("button", { name: /^Hear it/ })).not.toHaveClass("opacity-40");
  });

  it("shows the original's empty state in the my-schedule view", async () => {
    const user = userEvent.setup();
    render(<Page />);
    await user.click(await screen.findByRole("button", { name: FILTER }));
    expect(screen.getByText("No bookmarked sessions")).toBeInTheDocument();
    expect(screen.getByText(/in the header to start bookmarking/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit bookmarks" })).toBeInTheDocument();
  });

  it("counts only bookmarks whose session still exists (deleted sessions' ids stay in storage)", async () => {
    localStorage.setItem(scheduleBookmarksKey("s1"), JSON.stringify(["b", "deleted-1", "deleted-2"]));
    render(<Page />);
    expect(await screen.findByRole("button", { name: "Show my schedule only (1 bookmarked)" })).toBeInTheDocument();
    expect(document.querySelector("[data-schedule-header-count]")).toHaveTextContent(/^1$/);
  });

  it("shows no count when every stored bookmark's session is gone", async () => {
    localStorage.setItem(scheduleBookmarksKey("s1"), JSON.stringify(["deleted-1"]));
    render(<Page />);
    expect(await screen.findByRole("button", { name: "Show my schedule only" })).toBeInTheDocument();
    expect(document.querySelector("[data-schedule-header-count]")).toBeNull();
  });

  it("shows the header buttons without a count while nothing is bookmarked", async () => {
    render(<Page />);
    expect(await screen.findByRole("button", { name: "Show my schedule only" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit bookmarks" })).toBeInTheDocument();
  });

  it("has no header buttons without a channel (inline toolbar + top share stay) or with bookmarks off", () => {
    const { unmount } = render(<Page enabled={false} />);
    const toggles = screen.getAllByRole("button", { name: /^My schedule/ });
    expect(toggles).toHaveLength(1);
    expect(toggles[0]?.closest("[data-app-header]")).toBeNull();
    expect(screen.queryByRole("button", { name: "Edit bookmarks" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Share my schedule" })).toBeInTheDocument();
    unmount();

    render(<Page bookmarks={false} />);
    expect(screen.queryByRole("button", { name: FILTER })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: EDIT })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Share my schedule" })).not.toBeInTheDocument();
  });

  it("removes the header buttons when the schedule unmounts", async () => {
    function Wrapper({ show }: { show: boolean }) {
      return (
        <MemoryRouter>
          <HeaderActionsSlotProvider available>
            <AppHeader backgroundColor="#000" textColor="#fff" title="Fest" />
            {show && <ScheduleSection schedule={schedule} sectionId="s1" />}
          </HeaderActionsSlotProvider>
        </MemoryRouter>
      );
    }
    const { rerender } = render(<Wrapper show />);
    expect(await screen.findByRole("button", { name: FILTER })).toBeInTheDocument();
    rerender(<Wrapper show={false} />);
    expect(screen.queryByRole("button", { name: FILTER })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: EDIT })).not.toBeInTheDocument();
  });

  it("puts nothing in the header on a page without a schedule", () => {
    render(
      <MemoryRouter>
        <HeaderActionsSlotProvider available>
          <AppHeader backgroundColor="#000" textColor="#fff" title="Fest" />
          <main><p>No schedule here</p></main>
        </HeaderActionsSlotProvider>
      </MemoryRouter>,
    );
    expect(document.querySelector("[data-header-actions]")).toBeEmptyDOMElement();
  });

  it("lets only the first schedule section claim the header; the second keeps its inline controls and inherits the slot when the first goes", async () => {
    function Two({ first }: { first: boolean }) {
      return (
        <MemoryRouter>
          <HeaderActionsSlotProvider available>
            <AppHeader backgroundColor="#000" textColor="#fff" title="Fest" />
            {first && <ScheduleSection schedule={schedule} sectionId="s1" />}
            <ScheduleSection schedule={schedule} sectionId="s2" />
          </HeaderActionsSlotProvider>
        </MemoryRouter>
      );
    }
    const { rerender } = render(<Two first />);
    expect(await screen.findAllByRole("button", { name: "Edit bookmarks" })).toHaveLength(1);
    // The first section owns the header; the second shows its own pill.
    expect(screen.getAllByRole("button", { name: /^My schedule$/ })).toHaveLength(1);
    expect(document.querySelector("[data-header-actions]")).not.toBeEmptyDOMElement();
    rerender(<Two first={false} />);
    // The remaining section takes over the header and drops its inline pill.
    expect(await screen.findByRole("button", { name: "Edit bookmarks" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^My schedule$/ })).not.toBeInTheDocument();
  });
});
