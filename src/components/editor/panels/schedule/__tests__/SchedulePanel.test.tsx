/**
 * SchedulePanel tests: create-schedule flow, the session master → detail editor,
 * and structural edits, against a real editor store.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "vitest-axe";
import "vitest-axe/extend-expect";
import { SchedulePanel } from "../SchedulePanel";
import { resetFestivalOrganizerClients } from "@/hooks/editor/use-festival-organizer";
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

  it("marks a session as having no artist: a Subtitle field replaces Artists, and the list shows title · subtitle", async () => {
    const user = userEvent.setup();
    const store = makeStore(seeded());
    renderPanel(store);
    await user.click(screen.getByRole("button", { name: /Sessions/ }));
    await user.click(screen.getByText("All Artists · Opening"));
    expect(screen.getByLabelText("Artists")).toBeInTheDocument();

    await user.click(screen.getByRole("switch", { name: "No artist" }));
    expect(scheduleContent(store).sessions.find((s) => s.title === "Opening")?.noArtist).toBe(true);
    expect(screen.queryByLabelText("Artists")).not.toBeInTheDocument();
    await user.type(screen.getByLabelText("Subtitle (optional)"), "Doors at 19:30");
    expect(scheduleContent(store).sessions.find((s) => s.title === "Opening")?.subtitle).toBe("Doors at 19:30");

    await user.click(screen.getByRole("button", { name: "All sessions" }));
    expect(screen.getByText("Opening · Doors at 19:30")).toBeInTheDocument();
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

  it("does not tell organizers that bookmarks stay on the device only (reminders and Accounts sync them)", async () => {
    const user = userEvent.setup();
    renderPanel(makeStore(seeded()));
    await user.click(screen.getByRole("button", { name: /Display/ }));
    expect(screen.queryByText(/device only/)).not.toBeInTheDocument();
    expect(screen.getByText(/also in the festival's project when the Notifications reminders or the Accounts plugin are on/)).toBeInTheDocument();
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

  it("shows past-midnight and one-digit times in the time inputs, and changes nothing until edited", async () => {
    const user = userEvent.setup();
    const sections = seeded();
    const scheduleSection = sections[1] as Section & { content: { sessions: Record<string, unknown>[] } };
    scheduleSection.content.sessions = [
      { id: "late", dayId: "fri", title: "Late party", start: "24:30", end: "26:00", roomId: "r1" },
      { id: "early", dayId: "fri", title: "Early class", start: "9:00", end: "9:45", roomId: "r1" },
    ];
    const store = makeStore(sections);
    renderPanel(store);
    await user.click(screen.getByRole("button", { name: /Sessions/ }));
    await user.click(screen.getByText("Late party"));
    expect(screen.getByLabelText("Starts")).toHaveValue("00:30");
    expect(screen.getByLabelText("Ends")).toHaveValue("02:00");
    await user.click(screen.getByRole("button", { name: "All sessions" }));
    await user.click(screen.getByText("Early class"));
    expect(screen.getByLabelText("Starts")).toHaveValue("09:00");
    // Looking is not writing: the stored spelling stays until the organiser edits the field.
    expect(scheduleContent(store).sessions.find((s) => s.id === "late")).toMatchObject({ start: "24:30", end: "26:00" });

    // Add session after a past-midnight end: the copied start is one the input can show.
    await user.click(screen.getByRole("button", { name: "All sessions" }));
    await user.click(screen.getByRole("button", { name: /Add session/ }));
    expect(scheduleContent(store).sessions.at(-1)?.start).toBe("09:45");
  });

  it("finds sessions whose stored ids and references are padded", async () => {
    const user = userEvent.setup();
    const sections = seeded();
    const scheduleSection = sections[1] as Section & { content: Record<string, unknown> };
    // As an import stores them (the collab backfill only trims on the next hydration).
    scheduleSection.content.days = [{ id: " fri ", label: "Friday" }];
    scheduleSection.content.sessions = [{ id: " a ", dayId: " fri ", title: "Opening", start: "20:00", roomId: " r1 " }];
    const store = makeStore([]);
    store.getState().updatePage({ sections });
    renderPanel(store);
    await user.click(screen.getByRole("button", { name: /Sessions/ }));
    expect(screen.getByText("20:00 · Room 1")).toBeInTheDocument();
    await user.click(screen.getByText("Opening"));
    const title = screen.getByLabelText("Title");
    await user.type(title, "!");
    expect(scheduleContent(store).sessions).toEqual([
      expect.objectContaining({ id: "a", dayId: "fri", roomId: "r1", title: "Opening!" }),
    ]);
  });

  it("shows and publishes imported string points like the app reads them", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({ updatedAt: "x" }) });
    vi.stubGlobal("fetch", fetchMock);
    const sections = seeded();
    const scheduleSection = sections[1] as Section & { content: Record<string, unknown> };
    scheduleSection.content.teams = [{ id: " reds ", name: "Reds", points: "12" }];
    const store = makeStore([], { app_teams: true });
    store.getState().updatePage({ sections });
    renderPanel(store);
    await user.click(screen.getByRole("button", { name: /^Teams/ }));
    expect(screen.getByLabelText("Team 1 points")).toHaveValue(12);
    await user.click(screen.getByRole("button", { name: /Publish scores/ }));
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toEqual({ pageId: "p1", points: { reds: 12 } });
    vi.unstubAllGlobals();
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

  it("sizes an artist's photo relative to the others with a slider (only once there is a photo)", async () => {
    const user = userEvent.setup();
    const sections = seeded();
    const scheduleSection = sections[1] as Section & { content: Record<string, unknown> };
    scheduleSection.content.artists = [
      { id: "ana", name: "Ana", photo: "https://cdn.test/ana.webp", size: 120 },
      { id: "bo", name: "Bo" },
    ];
    const store = makeStore(sections);
    renderPanel(store);
    await user.click(screen.getByRole("button", { name: /^Artists/ }));
    // One slider: Ana has a photo, Bo does not.
    const slider = screen.getByRole("slider", { name: "Photo size" });
    expect(slider).toHaveAttribute("aria-valuenow", "120");
    slider.focus();
    fireEvent.keyDown(slider, { key: "ArrowRight" });
    expect(scheduleContent(store).artists.map((a) => a.size)).toEqual([125, undefined]);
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

  describe("with a valid festival app backend (Teams & scores needs no Notifications)", () => {
    const BACKEND = { app_teams: true, app_backend_url: "https://abcdefghijklmnopqrst.supabase.co", app_backend_anon_key: "sb_publishable_anon" };
    beforeEach(() => { resetFestivalOrganizerClients(); });
    afterEach(() => { vi.unstubAllGlobals(); });

    it("offers the organizer email-code sign-in instead of the button while signed out", async () => {
      const user = userEvent.setup();
      const fetchMock = vi.fn();
      vi.stubGlobal("fetch", fetchMock);
      renderPanel(makeStore(seeded(), BACKEND));
      await user.click(screen.getByRole("button", { name: /^Teams/ }));
      await user.click(screen.getByRole("button", { name: /Add team/ }));
      expect(screen.queryByRole("button", { name: /Publish scores/ })).not.toBeInTheDocument();
      expect(screen.getByText(/Live scores and each team's private WhatsApp group go to the festival's own project/)).toBeInTheDocument();
      expect(screen.getByLabelText("Organizer email")).toBeInTheDocument();
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("signed in, writes the points into the festival project and the media-CDN copy for older builds", async () => {
      const user = userEvent.setup();
      localStorage.setItem("sdc-organizer-session:abcdefghijklmnopqrst.supabase.co", JSON.stringify({ accessToken: "org", refreshToken: "r", expiresAt: 9_999_999_999, email: "org@fest.test" }));
      const calls: { method: string; url: string; body?: string; auth?: string }[] = [];
      vi.stubGlobal("fetch", vi.fn(async (input: string, init?: RequestInit) => {
        calls.push({ method: init?.method ?? "GET", url: input.replace(BACKEND.app_backend_url, ""), body: init?.body as string | undefined, auth: (init?.headers as Record<string, string> | undefined)?.Authorization });
        if (input.includes("/rest/v1/rpc/publish_live_scores")) return new Response(JSON.stringify("2026-11-05T20:00:00.123456+00:00"), { status: 200, headers: { "content-type": "application/json" } });
        return new Response(null, { status: 204 });
      }));
      const store = makeStore(seeded(), BACKEND);
      renderPanel(store);
      await user.click(screen.getByRole("button", { name: /^Teams/ }));
      await user.click(screen.getByRole("button", { name: /Add team/ }));
      await user.type(screen.getByLabelText("Team 1 points"), "42");
      expect(screen.getByText(/signed in as org@fest.test/)).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: /Publish scores/ }));
      expect(await screen.findByText(/Scores sent at/)).toBeInTheDocument();
      const teamId = scheduleContent(store).teams[0]?.id ?? "";
      // Signed in, the Teams group also reads each team's private WhatsApp group (schema 24).
      expect(calls.some((c) => c.url.startsWith("/rest/v1/rpc/team_groups"))).toBe(true);
      const project = calls.filter((c) => c.url.startsWith("/rest/v1/") && !c.url.startsWith("/rest/v1/rpc/team_groups"));
      // Schema 13: one call, one transaction (organizer-api.test.ts covers the schema-12 fallback).
      expect(project.map((c) => `${c.method} ${c.url.split("?")[0] ?? ""}`)).toEqual(["POST /rest/v1/rpc/publish_live_scores"]);
      expect(JSON.parse(project[0]?.body ?? "{}")).toEqual({ points: { [teamId]: 42 } });
      expect(project.every((c) => c.auth === "Bearer org")).toBe(true);
      // The CDN copy goes through the editor's server with the EDITOR session, never the organizer token.
      const cdn = calls.filter((c) => c.url === "/api/v1/live-scores");
      expect(cdn).toHaveLength(1);
      expect(cdn[0]?.auth).toBe("Bearer t");
      expect(JSON.parse(cdn[0]?.body ?? "{}")).toEqual({ pageId: "p1", points: { [teamId]: 42 } });
      expect(calls.filter((c) => !c.url.startsWith("/rest/v1/rpc/team_groups"))).toHaveLength(2);
    });
  });

  it("adds a level and assigns it to a session; the filters switch is a display option", async () => {
    const user = userEvent.setup();
    const store = makeStore(seeded());
    renderPanel(store);
    // No level yet → the session form has no Level field.
    await user.click(screen.getByRole("button", { name: /^Sessions/ }));
    await user.click(screen.getByText("All Artists · Opening"));
    expect(screen.queryByRole("combobox", { name: /Level/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "All sessions" }));

    await user.click(screen.getByRole("button", { name: /^Levels/ }));
    await user.click(screen.getByRole("button", { name: /Add level/ }));
    await user.type(screen.getByLabelText("Level 1 name"), "Open level");
    const level = scheduleContent(store).levels[0];
    // The first colour not used by a category (the seeded Workshop isn't a palette colour).
    expect(level).toMatchObject({ label: "Open level", color: SCHEDULE_PALETTE[0] });

    await user.click(screen.getByRole("button", { name: /^Sessions/ }));
    await user.click(screen.getByText("All Artists · Opening"));
    await user.click(screen.getByRole("combobox", { name: /Level/ }));
    await user.click(await screen.findByRole("option", { name: "Open level" }));
    expect(scheduleContent(store).sessions.find((s) => s.id === "a")?.levelId).toBe(level?.id);
    expect(screen.getByText("20:00-21:00 · Room 1 · Workshop · Open level")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "All sessions" }));

    await user.click(screen.getByRole("button", { name: /Display/ }));
    await user.click(screen.getByRole("switch", { name: "Level and category filters" }));
    expect(scheduleSections(store.getState().page)[0]?.content).toMatchObject({ show_filters: false });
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
