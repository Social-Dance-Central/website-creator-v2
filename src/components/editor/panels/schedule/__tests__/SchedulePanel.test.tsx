/**
 * SchedulePanel tests: create-schedule flow, the session master → detail editor,
 * and structural edits, against a real editor store.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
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
// The poster renderer is canvas-heavy and loaded on click: mock it, assert on how the panel calls it.
const renderDayPosters = vi.hoisted(() => vi.fn());
vi.mock("@/lib/editor/schedule-poster", () => ({ renderDayPosters }));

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
      expect(screen.getByText(/Live scores go to the festival's own project/)).toBeInTheDocument();
      expect(screen.getByLabelText("Organizer email")).toBeInTheDocument();
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("signed in, writes the points into the festival project and the media-CDN copy for older builds (SEC-PUB-3)", async () => {
      const user = userEvent.setup();
      localStorage.setItem("sdc-organizer-session:abcdefghijklmnopqrst.supabase.co", JSON.stringify({ accessToken: "org", refreshToken: "r", expiresAt: 9_999_999_999, email: "org@fest.test" }));
      const calls: { method: string; url: string; body?: string; auth?: string }[] = [];
      vi.stubGlobal("fetch", vi.fn(async (input: string, init?: RequestInit) => {
        calls.push({ method: init?.method ?? "GET", url: input.replace(BACKEND.app_backend_url, ""), body: init?.body as string | undefined, auth: (init?.headers as Record<string, string> | undefined)?.Authorization });
        if (input.includes("/live_scores_meta?select=")) return new Response(JSON.stringify([{ updated_at: "2026-11-05T20:00:00.123456+00:00" }]), { status: 201, headers: { "content-type": "application/json" } });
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
      const project = calls.filter((c) => c.url.startsWith("/rest/v1/"));
      expect(project.map((c) => `${c.method} ${c.url.split("?")[0] ?? ""}`)).toEqual([
        "POST /rest/v1/live_scores",
        "DELETE /rest/v1/live_scores",
        "DELETE /rest/v1/live_scores_meta",
        "POST /rest/v1/live_scores_meta",
      ]);
      expect(JSON.parse(project[0]?.body ?? "[]")).toEqual([{ team_id: teamId, points: 42 }]);
      expect(project.every((c) => c.auth === "Bearer org")).toBe(true);
      // The CDN copy goes through the editor's server with the EDITOR session, never the organizer token.
      const cdn = calls.filter((c) => c.url === "/api/v1/live-scores");
      expect(cdn).toHaveLength(1);
      expect(cdn[0]?.auth).toBe("Bearer t");
      expect(JSON.parse(cdn[0]?.body ?? "{}")).toEqual({ pageId: "p1", points: { [teamId]: 42 } });
      expect(calls).toHaveLength(5);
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

  describe("Instagram export", () => {
    const poster = (dayId: string, label: string) => ({
      dayId, label, slug: label.toLowerCase(), blob: new Blob(["png"], { type: "image/png" }), width: 1080, height: 1920,
    });

    beforeEach(() => {
      renderDayPosters.mockReset();
      renderDayPosters.mockResolvedValue([poster("fri", "FRIDAY"), poster("sat", "SATURDAY")]);
      URL.createObjectURL = vi.fn(() => "blob:poster");
      URL.revokeObjectURL = vi.fn();
      const root = document.createElement("div");
      root.setAttribute("data-theme-root", "");
      root.id = "preview-root";
      document.body.appendChild(root);
    });
    afterEach(() => {
      document.getElementById("preview-root")?.remove();
    });

    it("creates one image per selected day in the chosen format and offers downloads", async () => {
      const user = userEvent.setup();
      const store = makeStore(seeded(), { slug: "bcr" });
      renderPanel(store);
      await user.click(screen.getByRole("button", { name: /Instagram export/ }));
      // The 4:5 post is the default format.
      expect(screen.getByRole("radio", { name: "Post 1080×1350" })).toBeChecked();

      await user.click(screen.getByRole("radio", { name: "Story 1080×1920" }));
      await user.click(screen.getByRole("button", { name: "Saturday" })); // deselect Saturday
      await user.click(screen.getByRole("button", { name: "Create images" }));

      expect(renderDayPosters).toHaveBeenCalledTimes(1);
      expect(renderDayPosters).toHaveBeenCalledWith(expect.objectContaining({
        dayIds: ["fri"],
        format: "story",
        eyebrow: "Festival",
        root: document.getElementById("preview-root"),
        sources: { logo: undefined, background: undefined },
      }));
      expect(await screen.findByRole("button", { name: "Download FRIDAY" })).toBeInTheDocument();
      expect(screen.getByRole("img", { name: "FRIDAY image" })).toHaveAttribute("src", "blob:poster");
      // Two images came back: a bulk download is offered too.
      expect(screen.getByRole("button", { name: "Download all" })).toBeInTheDocument();

      // Changing a setting discards images made with the old one.
      await user.click(screen.getByRole("radio", { name: "Post 1080×1350" }));
      expect(screen.queryByRole("button", { name: "Download FRIDAY" })).not.toBeInTheDocument();
    });

    it("discards the images when the schedule, the language or the logo change (ARCH-SCHED-9)", async () => {
      const user = userEvent.setup();
      const store = makeStore(seeded());
      renderPanel(store);
      await user.click(screen.getByRole("button", { name: /Instagram export/ }));
      const edit = (change: (page: Page) => Page) => {
        act(() => { store.getState().setPage(change(store.getState().page!)); });
      };
      const create = async () => {
        await user.click(screen.getByRole("button", { name: "Create images" }));
        expect(await screen.findByRole("button", { name: "Download FRIDAY" })).toBeInTheDocument();
      };
      const gone = () => expect(screen.queryByRole("button", { name: "Download FRIDAY" })).not.toBeInTheDocument();

      await create();
      edit((page) => ({
        ...page,
        sections: page.sections?.map((s) => (s.id === "sched" ? { ...s, content: { ...s.content, all_rooms_label: "Main hall" } } : s)),
      }));
      gone();

      await create();
      edit((page) => ({ ...page, default_language: "es" }));
      gone();

      await create();
      edit((page) => ({
        ...page,
        sections: page.sections?.map((s) => (s.id === "sched" ? { ...s, content: { ...s.content, export_logo: "https://cdn.test/logo.png" } } : s)),
      }));
      gone();
    });

    it("exports every day by default and uses the saved background", async () => {
      const user = userEvent.setup();
      const sections = seeded();
      (sections[1] as Section).content = { ...(sections[1] as Section).content, export_background: "https://cdn.test/bg.jpg" };
      const store = makeStore(sections);
      renderPanel(store);
      expect(screen.getByRole("button", { name: /Instagram export/ })).toHaveTextContent("Custom background");
      await user.click(screen.getByRole("button", { name: /Instagram export/ }));
      await user.click(screen.getByRole("button", { name: "Create images" }));
      expect(renderDayPosters).toHaveBeenCalledWith(expect.objectContaining({
        dayIds: ["fri", "sat"],
        format: "post",
        sources: { logo: undefined, background: "https://cdn.test/bg.jpg" },
      }));
    });

    it("draws the export logo when one is uploaded, else the page logo", async () => {
      const user = userEvent.setup();
      const sections = seeded();
      (sections[1] as Section).content = { ...(sections[1] as Section).content, export_logo: "https://cdn.test/logo-plain.png" };
      renderPanel(makeStore(sections, { logo: "https://cdn.test/page-logo.png" }));
      await user.click(screen.getByRole("button", { name: /Instagram export/ }));
      expect(screen.getByText("Drawn at the bottom left of the images. Without one, your page logo is used.")).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Create images" }));
      expect(renderDayPosters).toHaveBeenCalledWith(expect.objectContaining({
        sources: { logo: "https://cdn.test/logo-plain.png", background: undefined },
      }));
    });

    it("uploads a layout JSON (validated, bad keys reported), passes it to the renderer, and can remove it", async () => {
      const user = userEvent.setup();
      const store = makeStore(seeded());
      renderPanel(store);
      await user.click(screen.getByRole("button", { name: /Instagram export/ }));
      expect(screen.getByText("Stock layout")).toBeInTheDocument();
      const file = new File([JSON.stringify({ grid: { mode: "rows" }, timeColumn: { separator: " - " }, header: { glow: "yes" } })], "layout.json", { type: "application/json" });
      await user.upload(screen.getByLabelText("Layout JSON file"), file);
      expect(await screen.findByText("Custom layout")).toBeInTheDocument();
      expect(screen.getByRole("status")).toHaveTextContent("header.glow");
      await user.click(screen.getByRole("button", { name: "Create images" }));
      expect(renderDayPosters).toHaveBeenCalledWith(expect.objectContaining({
        layout: expect.objectContaining({ grid: expect.objectContaining({ mode: "rows" }), timeColumn: expect.objectContaining({ separator: " - " }) }),
      }));
      // Saved on the section, normalised.
      const section = store.getState().page?.sections?.find((x) => x.type === "schedule");
      expect((section?.content as { export_layout?: { grid?: { mode?: string } } }).export_layout?.grid?.mode).toBe("rows");
      await user.click(screen.getByRole("button", { name: "Remove the custom layout" }));
      expect(screen.getByText("Stock layout")).toBeInTheDocument();
    });

    it("rejects a file that is not JSON", async () => {
      const user = userEvent.setup();
      renderPanel(makeStore(seeded()));
      await user.click(screen.getByRole("button", { name: /Instagram export/ }));
      await user.upload(screen.getByLabelText("Layout JSON file"), new File(["{nope"], "layout.json", { type: "application/json" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("not valid JSON");
    });

    it("asks to open the preview when none is mounted, and can't create without a day", async () => {
      const user = userEvent.setup();
      document.getElementById("preview-root")?.remove();
      renderPanel(makeStore(seeded()));
      await user.click(screen.getByRole("button", { name: /Instagram export/ }));
      await user.click(screen.getByRole("button", { name: "Create images" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("Open the page preview first");
      expect(renderDayPosters).not.toHaveBeenCalled();

      await user.click(screen.getByRole("button", { name: "Friday" }));
      await user.click(screen.getByRole("button", { name: "Saturday" }));
      expect(screen.getByRole("button", { name: "Create images" })).toBeDisabled();
    });

    it("reports a failed render", async () => {
      const user = userEvent.setup();
      renderDayPosters.mockRejectedValue(new Error("canvas"));
      renderPanel(makeStore(seeded()));
      await user.click(screen.getByRole("button", { name: /Instagram export/ }));
      await user.click(screen.getByRole("button", { name: "Create images" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't create the images");
    });
  });

  it("has no axe violations", async () => {
    const store = makeStore(seeded());
    const { container } = renderPanel(store);
    expect(await axe(container)).toHaveNoViolations();
  });
});
