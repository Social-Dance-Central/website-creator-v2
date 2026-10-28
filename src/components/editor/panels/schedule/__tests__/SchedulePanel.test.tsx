/**
 * SchedulePanel tests: create-schedule flow, the session master → detail editor,
 * and structural edits, against a real editor store.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "vitest-axe";
import "vitest-axe/extend-expect";
import { SchedulePanel } from "../SchedulePanel";
import { createEditorStore } from "@/store/editor-store";
import { useUIStore } from "@/store";
import { SCHEDULE_PALETTE, readScheduleContent, scheduleSections } from "@/lib/editor/schedule-editing";
import type { EditorStoreApi } from "@/store";
import type { Page, Section } from "@/types";

vi.mock("@/components/editor/shared/RichTextEditor", () => ({
  RichTextEditor: ({ ariaLabel }: { ariaLabel?: string }) => <div data-testid="rich-text-editor" aria-label={ariaLabel} />,
}));
vi.mock("@/components/editor/shared/ColorPickerPopover", () => ({
  ColorPickerPopover: () => null,
}));
vi.mock("@/hooks/editor/use-export", () => ({
  getAuthHeader: () => Promise.resolve("Bearer t"),
}));

beforeEach(() => {
  useUIStore.getState().setPreviewSlug(null);
  localStorage.clear();
});

function makeStore(sections: Section[] = [], extra: Partial<Page> = {}): EditorStoreApi {
  const store = createEditorStore();
  store.getState().setPage({ id: "p1", title: "Festival", slug: "festival", sections, app_mode: true, ...extra } as Page);
  return store;
}

function renderPanel(store: EditorStoreApi) {
  const view = render(<SchedulePanel page={store.getState().page!} storeApi={store} />);
  const unsubscribe = store.subscribe((state) => {
    if (state.page) view.rerender(<SchedulePanel page={state.page} storeApi={store} />);
  });
  return { ...view, unsubscribe };
}

const seeded = (): Section[] => [
  { id: "node", type: "metadata", label: "Schedule", show: true, sort_order: 0, layout: "card", navigation_mode: "page", page_slug: "schedule", content: {} } as Section,
  {
    id: "sched",
    type: "schedule",
    label: "Schedule",
    show: true,
    sort_order: 1,
    layout: "card",
    navigation_mode: "hidden",
    hidden_location: "parent",
    hidden_parent_id: "node",
    content: {
      days: [{ id: "fri", label: "Friday", date: "2026-11-27" }, { id: "sat", label: "Saturday", date: "2026-11-28" }],
      rooms: [{ id: "r1", name: "Room 1" }],
      categories: [{ id: "ws", label: "Workshop", color: "#4B36A0" }],
      sessions: [
        { id: "a", dayId: "fri", title: "Opening", artists: "All Artists", start: "20:00", end: "21:00", roomId: "r1", categoryId: "ws" },
        { id: "b", dayId: "sat", title: "Spins", start: "10:00", roomId: "r1", categoryId: "ws" },
      ],
    },
  } as Section,
];

function scheduleContent(store: EditorStoreApi) {
  const section = scheduleSections(store.getState().page)[0];
  return readScheduleContent(section?.content ?? {});
}

describe("SchedulePanel", () => {
  it("creates a Schedule page with a starter schedule", async () => {
    const user = userEvent.setup();
    const store = makeStore();
    renderPanel(store);
    await user.click(screen.getByRole("button", { name: /Create schedule page/ }));

    const sections = store.getState().page?.sections ?? [];
    const node = sections.find((s) => s.type === "metadata");
    const schedule = sections.find((s) => s.type === "schedule");
    expect(node).toMatchObject({ navigation_mode: "page", page_slug: "schedule", label: "Schedule" });
    expect(schedule).toMatchObject({ hidden_location: "parent", hidden_parent_id: node?.id });
    expect(scheduleContent(store).days).toHaveLength(1);
    expect(useUIStore.getState().previewSlug).toBe("schedule");
    expect(await screen.findByText("Shown on page “Schedule”")).toBeInTheDocument();
  });

  it("picks a free slug when /schedule is taken", async () => {
    const user = userEvent.setup();
    const store = makeStore([
      { id: "other", type: "metadata", label: "Other", show: true, sort_order: 0, layout: "card", navigation_mode: "page", page_slug: "schedule", content: {} } as Section,
    ]);
    renderPanel(store);
    await user.click(screen.getByRole("button", { name: /Create schedule page/ }));
    expect(store.getState().page?.sections?.some((s) => s.page_slug === "schedule-2")).toBe(true);
  });

  it("lists the selected day's sessions and edits one in the detail view", async () => {
    const user = userEvent.setup();
    const store = makeStore(seeded());
    renderPanel(store);
    await user.click(screen.getByRole("button", { name: /Sessions/ }));
    expect(screen.getByText("All Artists · Opening")).toBeInTheDocument();
    expect(screen.getByText("20:00-21:00 · Room 1 · Workshop")).toBeInTheDocument();

    await user.click(screen.getByRole("radio", { name: "Saturday" }));
    expect(screen.queryByText("All Artists · Opening")).not.toBeInTheDocument();
    await user.click(screen.getByText("Spins"));

    const title = screen.getByLabelText("Title");
    await user.clear(title);
    await user.type(title, "Turns");
    expect(scheduleContent(store).sessions.find((s) => s.id === "b")?.title).toBe("Turns");

    await user.click(screen.getByRole("button", { name: "All sessions" }));
    expect(screen.getByText("Turns")).toBeInTheDocument();
  });

  it("adds a session after the day's last one and opens it", async () => {
    const user = userEvent.setup();
    const store = makeStore(seeded());
    renderPanel(store);
    await user.click(screen.getByRole("button", { name: /Sessions/ }));
    await user.click(screen.getByRole("button", { name: /Add session/ }));
    const added = scheduleContent(store).sessions.at(-1);
    expect(added).toMatchObject({ dayId: "fri", start: "21:00", roomId: "r1", categoryId: "ws" });
    expect(screen.getByRole("button", { name: "All sessions" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Delete session/ }));
    expect(scheduleContent(store).sessions).toHaveLength(2);
  });

  it("deleting a day deletes its sessions", async () => {
    const user = userEvent.setup();
    const store = makeStore(seeded());
    renderPanel(store);
    await user.click(screen.getByRole("button", { name: /^Days/ }));
    await user.click(screen.getByRole("button", { name: "Remove Friday" }));
    const content = scheduleContent(store);
    expect(content.days.map((d) => d.id)).toEqual(["sat"]);
    expect(content.sessions.map((s) => s.id)).toEqual(["b"]);
  });

  it("toggles display options", async () => {
    const user = userEvent.setup();
    const store = makeStore(seeded());
    renderPanel(store);
    await user.click(screen.getByRole("button", { name: /Display/ }));
    await user.click(screen.getByRole("switch", { name: "My schedule bookmarks" }));
    expect(scheduleSections(store.getState().page)[0]?.content).toMatchObject({ enable_bookmarks: false });
  });

  it("hides the bookmarks option while the My schedule plugin is off", async () => {
    const user = userEvent.setup();
    renderPanel(makeStore(seeded(), { app_my_schedule: false }));
    await user.click(screen.getByRole("button", { name: /Display/ }));
    expect(screen.queryByRole("switch", { name: "My schedule bookmarks" })).not.toBeInTheDocument();
  });

  it("hides teams while Teams & scores is off", () => {
    renderPanel(makeStore(seeded()));
    expect(screen.queryByRole("button", { name: /^Teams/ })).not.toBeInTheDocument();
  });

  it("edits a team's scoreboard points", async () => {
    const user = userEvent.setup();
    const store = makeStore(seeded(), { app_teams: true });
    renderPanel(store);
    await user.click(screen.getByRole("button", { name: /^Teams/ }));
    await user.click(screen.getByRole("button", { name: /Add team/ }));
    await user.type(screen.getByLabelText("Team 1 points"), "42");
    expect(scheduleContent(store).teams[0]).toMatchObject({ points: 42 });
  });

  it("publishes only the team points to the live app", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({ updatedAt: "x" }) });
    vi.stubGlobal("fetch", fetchMock);
    const store = makeStore(seeded(), { app_teams: true });
    renderPanel(store);
    await user.click(screen.getByRole("button", { name: /^Teams/ }));
    expect(screen.queryByRole("button", { name: /Publish scores/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Add team/ }));
    await user.type(screen.getByLabelText("Team 1 points"), "42");
    await user.click(screen.getByRole("button", { name: /Publish scores/ }));

    const teamId = scheduleContent(store).teams[0]?.id ?? "";
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/v1/live-scores");
    expect(JSON.parse(init.body as string)).toEqual({ pageId: "p1", points: { [teamId]: 42 } });
    expect(await screen.findByText(/Scores sent at/)).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it("adds a team and assigns it to a session", async () => {
    const user = userEvent.setup();
    const store = makeStore(seeded(), { app_teams: true });
    renderPanel(store);
    await user.click(screen.getByRole("button", { name: /^Teams/ }));
    await user.click(screen.getByRole("button", { name: /Add team/ }));
    await user.type(screen.getByLabelText("Team 1 name"), "Piroufae");
    const team = scheduleContent(store).teams[0];
    // New teams get a neutral palette colour, never an event's branding.
    expect(team).toMatchObject({ name: "Piroufae", color: SCHEDULE_PALETTE[0] });

    await user.click(screen.getByRole("button", { name: /^Sessions/ }));
    await user.click(screen.getByText("All Artists · Opening"));
    await user.click(screen.getByRole("combobox", { name: /Team/ }));
    await user.click(await screen.findByRole("option", { name: "Piroufae" }));
    expect(scheduleContent(store).sessions.find((s) => s.id === "a")?.teamId).toBe(team?.id);
  });

  it("has no axe violations", async () => {
    const store = makeStore(seeded());
    const { container } = renderPanel(store);
    expect(await axe(container)).toHaveNoViolations();
  });
});
