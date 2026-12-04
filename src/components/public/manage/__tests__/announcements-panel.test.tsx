import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Announcement, AnnouncementInput, OrganizerApi, PushStats } from "@/lib/public/organizer-api";
import type { PublicScheduleTeam } from "@/lib/public/schedule";
import { AnnouncementsPanel } from "../AnnouncementsPanel";
import { chooseThemedOption } from "@/test/themed-select";

/** A fake OrganizerApi that records what the panel asked it to create, edit or delete. */
function fakeApi(overrides: Partial<Record<keyof OrganizerApi, unknown>> = {}, seed: Announcement[] = []) {
  const created: AnnouncementInput[] = [];
  const updated: { id: string; input: AnnouncementInput }[] = [];
  const deleted: string[] = [];
  const history: Announcement[] = seed.slice();
  const toRow = (input: AnnouncementInput, id: string): Announcement => ({
    id, title: input.title, body: input.body ?? null, url: input.url ?? null,
    kind: input.kind ?? "info", team: input.team?.name ?? null, team_color: input.team?.color ?? null, team_only: input.team?.only ?? false,
    publish_at: input.publish_at ?? new Date().toISOString(), created_at: new Date().toISOString(), sent_at: null, announcement_deliveries: null,
  });
  const api = {
    pushStats: vi.fn(async (): Promise<PushStats> => ({ subscribers: 7, stale: 0 })),
    listAnnouncements: vi.fn(async (): Promise<Announcement[]> => history.slice()),
    createAnnouncement: vi.fn(async (input: AnnouncementInput) => {
      created.push(input);
      const row = toRow(input, `a${String(created.length)}`);
      history.unshift(row);
      return row;
    }),
    updateAnnouncement: vi.fn(async (id: string, input: AnnouncementInput) => {
      updated.push({ id, input });
      const prev = history.find((a) => a.id === id);
      const row = { ...toRow(input, id), created_at: prev?.created_at ?? new Date().toISOString() };
      const idx = history.findIndex((a) => a.id === id);
      if (idx >= 0) history[idx] = row;
      return row;
    }),
    deleteAnnouncement: vi.fn(async (id: string) => { deleted.push(id); history.splice(0, history.length, ...history.filter((a) => a.id !== id)); }),
    accessToken: vi.fn(async () => "token"),
    ...overrides,
  };
  return { api: api as unknown as OrganizerApi, created, updated, deleted };
}

const TEAMS: PublicScheduleTeam[] = [
  { id: "fuego", name: "Fuego", fullName: "Casa Fuego", color: "#ff3b30" } as PublicScheduleTeam,
  { id: "agua", name: "Agua", fullName: "Casa Agua", color: "#0a84ff" } as PublicScheduleTeam,
];

afterEach(() => { vi.restoreAllMocks(); });

describe("AnnouncementsPanel", () => {
  it("shows the subscriber count, an always-visible empty Scheduled card and an empty history", async () => {
    const { api } = fakeApi();
    render(<AnnouncementsPanel api={api} />);
    expect(await screen.findByText("7")).toBeInTheDocument();
    expect(await screen.findByText("Scheduled")).toBeInTheDocument();
    expect(await screen.findByText("No messages scheduled.")).toBeInTheDocument();
    expect(await screen.findByText("No announcements sent yet.")).toBeInTheDocument();
  });

  it("creates and sends an announcement now, then reports how many phones got it", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true, results: [{ id: "a1", sent: 5, failed: 0 }] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const { api, created } = fakeApi();
    const user = userEvent.setup();
    render(<AnnouncementsPanel api={api} />);
    await screen.findByText("7");
    await user.type(screen.getByPlaceholderText("Doors open at 8"), "Doors open now");
    await user.click(screen.getByRole("button", { name: /Send to all/ }));
    await waitFor(() => { expect(created).toHaveLength(1); });
    expect(created[0]).toMatchObject({ title: "Doors open now", kind: "info" });
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/announcements/dispatch", expect.objectContaining({ method: "POST" }));
    expect(await screen.findByText("Sent to 5 phones.")).toBeInTheDocument();
  });

  it("refuses an empty title", async () => {
    const { api, created } = fakeApi();
    const user = userEvent.setup();
    render(<AnnouncementsPanel api={api} />);
    await screen.findByText("7");
    await user.click(screen.getByRole("button", { name: /Send to all/ }));
    expect(await screen.findByText("Enter a title.")).toBeInTheDocument();
    expect(created).toHaveLength(0);
  });

  it("offers the House type with teams and builds the house payload with its match keys", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: true, results: [] }), { status: 200 })));
    const { api, created } = fakeApi();
    const user = userEvent.setup();
    render(<AnnouncementsPanel api={api} teams={TEAMS} />);
    await screen.findByText("7");
    await chooseThemedOption(user, screen.getByLabelText("Type"), "House");
    await user.click(screen.getByRole("checkbox"));
    await user.type(screen.getByPlaceholderText("Doors open at 8"), "Meet at the bar");
    await user.click(screen.getByRole("button", { name: /Send to Fuego/ }));
    await waitFor(() => { expect(created).toHaveLength(1); });
    expect(created[0]).toMatchObject({
      kind: "team",
      team: { name: "Fuego", color: "#ff3b30", only: true, keys: ["fuego", "casa fuego"] },
    });
  });

  it("lists a future-scheduled message under Scheduled, apart from sent History", async () => {
    const future = new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString();
    const past = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const rows: Announcement[] = [
      { id: "s1", title: "Afterparty", body: null, url: null, kind: "info", team: null, team_color: null, team_only: false, publish_at: future, created_at: past, sent_at: null, announcement_deliveries: null },
      { id: "h1", title: "Welcome", body: null, url: null, kind: "info", team: null, team_color: null, team_only: false, publish_at: past, created_at: past, sent_at: past, announcement_deliveries: [{ sent: 3, failed: 0, finished_at: past }] },
    ];
    const { api } = fakeApi({ listAnnouncements: vi.fn(async () => rows) });
    render(<AnnouncementsPanel api={api} />);
    const scheduledHeading = await screen.findByText("Scheduled");
    const scheduledCard = scheduledHeading.closest("div") as HTMLElement;
    expect(within(scheduledCard).getByText("Afterparty")).toBeInTheDocument();
    expect(within(scheduledCard).queryByText("Welcome")).not.toBeInTheDocument();
    const historyCard = screen.getByText("History").closest("div") as HTMLElement;
    expect(within(historyCard).getByText("Welcome")).toBeInTheDocument();
    expect(within(historyCard).queryByText("Afterparty")).not.toBeInTheDocument();
  });

  it("edits a scheduled announcement in place instead of recreating it", async () => {
    // Minute-aligned: the datetime-local field the editor prefills has minute precision.
    const futureMs = Math.floor((Date.now() + 3 * 60 * 60 * 1000) / 60000) * 60000;
    const future = new Date(futureMs).toISOString();
    const past = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const seed: Announcement[] = [
      { id: "s1", title: "Afterparty", body: "Old plan", url: null, kind: "info", team: null, team_color: null, team_only: false, publish_at: future, created_at: past, sent_at: null, announcement_deliveries: null },
    ];
    const { api, created, updated } = fakeApi({ listAnnouncements: vi.fn(async () => seed.slice()) }, seed);
    const user = userEvent.setup();
    render(<AnnouncementsPanel api={api} />);
    const row = await screen.findByText("Afterparty");
    const li = row.closest("li") as HTMLElement;
    await user.click(within(li).getByRole("button", { name: /Edit “Afterparty”/ }));
    // The composer prefills from the row and switches to the edit affordances.
    expect(await screen.findByText("Editing a scheduled announcement")).toBeInTheDocument();
    const titleInput = screen.getByPlaceholderText("Doors open at 8");
    expect(titleInput).toHaveValue("Afterparty");
    await user.clear(titleInput);
    await user.type(titleInput, "Afterparty moved");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => { expect(updated).toHaveLength(1); });
    expect(created).toHaveLength(0);
    const edit = updated[0];
    expect(edit?.id).toBe("s1");
    expect(edit?.input).toMatchObject({ title: "Afterparty moved", kind: "info" });
    expect(edit?.input.publish_at).toBe(future);
    // The composer closes and the panel confirms the save.
    expect(await screen.findByText("Changes saved.")).toBeInTheDocument();
    expect(screen.queryByText("Editing a scheduled announcement")).not.toBeInTheDocument();
  });

  it("only offers Edit on scheduled rows, not sent ones", async () => {
    const future = new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString();
    const past = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const rows: Announcement[] = [
      { id: "s1", title: "Afterparty", body: null, url: null, kind: "info", team: null, team_color: null, team_only: false, publish_at: future, created_at: past, sent_at: null, announcement_deliveries: null },
      { id: "h1", title: "Welcome", body: null, url: null, kind: "info", team: null, team_color: null, team_only: false, publish_at: past, created_at: past, sent_at: past, announcement_deliveries: [{ sent: 3, failed: 0, finished_at: past }] },
    ];
    const { api } = fakeApi({ listAnnouncements: vi.fn(async () => rows) });
    render(<AnnouncementsPanel api={api} />);
    await screen.findByText("Afterparty");
    expect(screen.getByRole("button", { name: /Edit “Afterparty”/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Edit “Welcome”/ })).not.toBeInTheDocument();
  });

  it("deletes a history row after a confirm tap", async () => {
    const { api, deleted } = fakeApi();
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: true, results: [] }), { status: 200 })));
    const user = userEvent.setup();
    render(<AnnouncementsPanel api={api} />);
    await screen.findByText("7");
    await user.type(screen.getByPlaceholderText("Doors open at 8"), "Lost and found");
    await user.click(screen.getByRole("button", { name: /Send to all/ }));
    const row = await screen.findByText("Lost and found");
    const li = row.closest("li") as HTMLElement;
    await user.click(within(li).getByRole("button", { name: /Delete “Lost and found”/ }));
    await user.click(within(li).getByRole("button", { name: "Delete?" }));
    await waitFor(() => { expect(deleted).toEqual(["a1"]); });
  });
});
