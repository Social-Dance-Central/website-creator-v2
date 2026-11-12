/**
 * The announcement composer inside NotificationsPanel (Notifications plugin on,
 * push keys published, organizer signed in): subscribers + prune, send now via the
 * published app's dispatch route, scheduling, history and delete, against a fake
 * organizer API and a mocked published app.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "vitest-axe";
import "vitest-axe/extend-expect";
import { NotificationsPanel } from "../NotificationsPanel";
import { describeError, resolveSendTarget } from "../Announcements";
import { useAuthStore } from "@/store/auth-store";
import { activateEditorLocale } from "@/i18n/i18n";
import type { Announcement, OrganizerApi, OrganizerSession } from "@/lib/public/organizer-api";
import type { Page } from "@/types";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), message: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const page = (over: Partial<Page> = {}) =>
  ({
    id: "p1",
    title: "Festival",
    app_mode: true,
    app_notifications: true,
    app_backend_url: "https://abcdefghijklmnopqrst.supabase.co",
    app_backend_anon_key: "sb_publishable_anon",
    app_push_public_key: "B" + "A".repeat(86),
    canonical_url: "https://app.festival.test/",
    // Admin → App backend: the only place the organizer's token is sent.
    app_published_url: "https://app.festival.test",
    ...over,
  }) as unknown as Page;

const signed: OrganizerSession = { accessToken: "tok", refreshToken: "r", expiresAt: 9e9, email: "org@fest.test" };

function fakeApi(initial: OrganizerSession | null) {
  let session = initial;
  const listeners = new Set<(s: OrganizerSession | null) => void>();
  const announcements: Announcement[] = [
    { id: "n1", kind: "info", title: "Doors open", body: "Registration on the first floor.", url: null, publish_at: "2026-11-27T17:00:00Z", created_at: "2026-11-27T16:00:00Z", sent_at: "2026-11-27T17:00:10Z", announcement_deliveries: [{ sent: 118, failed: 2, finished_at: "2026-11-27T17:00:20Z" }] },
    { id: "n2", kind: "urgent", title: "Secret afterparty", body: null, url: "/schedule", publish_at: "2099-01-01T00:00:00Z", created_at: "2026-11-27T16:00:00Z", sent_at: null, announcement_deliveries: [] },
  ];
  const api = {
    get session() { return session; },
    onSession: (fn: (s: OrganizerSession | null) => void) => { listeners.add(fn); return () => listeners.delete(fn); },
    requestCode: vi.fn(async () => undefined),
    verifyCode: vi.fn(async (email: string) => {
      session = { ...signed, email };
      listeners.forEach((fn) => { fn(session); });
      return session;
    }),
    signOut: vi.fn(async () => { session = null; listeners.forEach((fn) => { fn(null); }); }),
    accessToken: vi.fn(async () => "tok"),
    pushStats: vi.fn(async () => ({ subscribers: 120, stale: 2 })),
    listAnnouncements: vi.fn(async () => [...announcements]),
    createAnnouncement: vi.fn(async (input: { title: string; body?: string | null; url?: string | null; publish_at?: string; kind?: Announcement["kind"] }) => {
      const row: Announcement = { id: `n${String(announcements.length + 1)}`, kind: input.kind ?? "info", title: input.title.trim(), body: input.body ?? null, url: input.url ?? null, publish_at: input.publish_at ?? new Date().toISOString(), created_at: new Date().toISOString(), sent_at: null, announcement_deliveries: [] };
      announcements.unshift(row);
      return row;
    }),
    deleteAnnouncement: vi.fn(async (id: string) => { const i = announcements.findIndex((a) => a.id === id); if (i >= 0) announcements.splice(i, 1); }),
    listCodes: vi.fn(async () => []),
    listAttendees: vi.fn(async () => []),
  };
  return { api: api as unknown as OrganizerApi, mocks: api };
}

const renderPanel = (p: Page, api: OrganizerApi) => render(<NotificationsPanel page={p} updatePage={vi.fn()} api={api} />);

const BACKEND_URL = "https://abcdefghijklmnopqrst.supabase.co";
const dispatchCalls = () => (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.filter((c) => String(c[0]).includes("/api/v1/"));

beforeEach(() => {
  window.localStorage.clear();
  // The composer lives inside the Notifications group: start with that group open.
  window.localStorage.setItem("editor:panel:notifications:open", "notifications");
  useAuthStore.setState({ isAdmin: true, user: { id: "u1", email: "admin@fest.test" } } as never);
  vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url.endsWith("/api/v1/announcements/dispatch")) return new Response(JSON.stringify({ ok: true, results: [{ id: "n3", sent: 118, failed: 2 }] }), { status: 200 });
    if (url.endsWith("/api/v1/push/prune")) return new Response(JSON.stringify({ ok: true, removed: 2, remaining: 118 }), { status: 200 });
    return new Response("{}", { status: 404 });
  }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("Announcements in the Notifications tab", () => {
  it("asks for push keys, then for the database login, before showing the composer", async () => {
    const user = userEvent.setup();
    const { api } = fakeApi(null);
    const { unmount } = renderPanel(page({ app_push_public_key: "" }), api);
    expect(screen.getByText(/Generate push keys in Admin/)).toBeInTheDocument();
    expect(screen.queryByText("Database login")).not.toBeInTheDocument();
    unmount();

    renderPanel(page(), api);
    expect(screen.getByText(/Log in under Database login below/)).toBeInTheDocument();
    expect(screen.getByText("Not logged in")).toBeInTheDocument();
    expect(screen.queryByText("New announcement")).not.toBeInTheDocument();
    await user.click(screen.getByText("Database login"));
    // It says which features need the login.
    expect(screen.getByText(/send announcements and see subscribers and history/)).toBeInTheDocument();
    expect(screen.getByText(/generate, download and print wristband code lists/)).toBeInTheDocument();
    expect(screen.getByText(/publish live scores/)).toBeInTheDocument();
    expect(screen.getByLabelText("Organizer email")).toBeInTheDocument();
  });

  it("shows subscribers and history, sends now through the published app, and cleans stale subscriptions", async () => {
    const user = userEvent.setup();
    const { api, mocks } = fakeApi(signed);
    renderPanel(page(), api);
    // Sections start collapsed: the subscriber count shows in the section summary.
    expect(await screen.findByText("120 phones")).toBeInTheDocument();

    await user.click(screen.getByText("History"));
    expect(screen.getByText("Doors open")).toBeInTheDocument();
    expect(screen.getByText(/118 delivered · 2 failed/)).toBeInTheDocument();
    expect(screen.getByText(/Scheduled for/)).toBeInTheDocument();

    await user.click(screen.getByText("New announcement"));
    await user.type(screen.getByLabelText("Title"), "Workshop moved");
    await user.type(screen.getByLabelText("Message"), "Room B");
    await user.click(screen.getByRole("button", { name: "Send to all subscribers" }));
    await waitFor(() => { expect(mocks.createAnnouncement).toHaveBeenCalledWith({ title: "Workshop moved", body: "Room B", url: "", kind: "info", publish_at: undefined }); });
    await waitFor(() => { expect(toast.success).toHaveBeenCalledWith("Sent. 118 delivered, 2 failed."); });
    const dispatch = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.find((c) => String(c[0]).endsWith("/api/v1/announcements/dispatch"));
    expect(dispatch?.[0]).toBe("https://app.festival.test/api/v1/announcements/dispatch");
    expect((dispatch?.[1] as RequestInit).headers).toEqual({ Authorization: "Bearer tok" });

    await user.click(screen.getByText("Subscribers"));
    expect(screen.getByText("120")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clean stale subscriptions" }));
    await waitFor(() => { expect(toast.success).toHaveBeenCalledWith("Removed 2 stale subscriptions."); });
  });

  it("picks the announcement type (info by default), sends it, resets it, and names it in the history", async () => {
    const user = userEvent.setup();
    const { api, mocks } = fakeApi(signed);
    renderPanel(page(), api);
    await screen.findByText("120 phones");
    await user.click(screen.getByText("New announcement"));
    const type = screen.getByRole("radiogroup", { name: "Announcement type" });
    expect(within(type).getAllByRole("radio").map((r) => r.textContent)).toEqual(["Info", "Schedule change", "Urgent"]);
    expect(within(type).getByRole("radio", { name: "Info" })).toHaveAttribute("aria-checked", "true");
    await user.click(within(type).getByRole("radio", { name: "Urgent" }));
    await user.type(screen.getByLabelText("Title"), "Room 3 closed");
    await user.click(screen.getByRole("button", { name: "Send to all subscribers" }));
    await waitFor(() => { expect(mocks.createAnnouncement).toHaveBeenCalledWith(expect.objectContaining({ title: "Room 3 closed", kind: "urgent" })); });
    await waitFor(() => { expect(within(type).getByRole("radio", { name: "Info" })).toHaveAttribute("aria-checked", "true"); });

    await user.click(screen.getByText("History"));
    const history = screen.getByRole("list");
    const typed = [...history.querySelectorAll("[data-history-kind]")].map((el) => [el.getAttribute("data-history-kind"), el.textContent]);
    expect(typed).toEqual([["urgent", "Urgent ·"], ["urgent", "Urgent ·"]]);
    expect(within(history).getByText("Doors open").querySelector("[data-history-kind]")).toBeNull();
  });

  it("offers the House type only while Teams & scores has houses; sends a house announcement to that house only", async () => {
    const user = userEvent.setup();
    const { api, mocks } = fakeApi(signed);
    const { unmount } = renderPanel(page(), api);
    await screen.findByText("120 phones");
    await user.click(screen.getByText("New announcement"));
    expect(within(screen.getByRole("radiogroup", { name: "Announcement type" })).queryByRole("radio", { name: "House" })).toBeNull();
    unmount();

    const teams = [
      { id: "fuego", name: "Fuego", fullName: "Casa Fuego", color: "#E5484D" },
      { id: "agua", name: "Agua", color: "#2563EB" },
    ];
    renderPanel(page({ app_teams: true, sections: [{ id: "s1", type: "schedule", sort_order: 0, content: { teams } }] } as never), api);
    await screen.findByText("120 phones");
    await user.click(screen.getByText("New announcement"));
    const type = screen.getByRole("radiogroup", { name: "Announcement type" });
    expect(within(type).getAllByRole("radio").map((r) => r.textContent)).toEqual(["Info", "Schedule change", "Urgent", "House"]);
    await user.click(within(type).getByRole("radio", { name: "House" }));
    // The first house is picked; "Only this house" is off (everyone gets it, named after the house).
    expect(screen.getByRole("combobox", { name: "House" })).toHaveTextContent("Fuego");
    expect(screen.getByText("Everyone gets it, named after Fuego.")).toBeInTheDocument();
    await user.click(screen.getByRole("switch", { name: "Only this house" }));
    await user.type(screen.getByLabelText("Title"), "Meet at the bar");
    await user.click(screen.getByRole("button", { name: "Send to Fuego" }));
    await waitFor(() => {
      expect(mocks.createAnnouncement).toHaveBeenCalledWith(expect.objectContaining({
        title: "Meet at the bar", kind: "team", team: { name: "Fuego", color: "#E5484D", keys: ["fuego", "casa fuego"], only: true },
      }));
    });
    // The form goes back to info.
    await waitFor(() => { expect(within(type).getByRole("radio", { name: "Info" })).toHaveAttribute("aria-checked", "true"); });
  });

  it("names a house announcement in the history by its house, in its colour", async () => {
    const user = userEvent.setup();
    const { api, mocks } = fakeApi(signed);
    mocks.listAnnouncements.mockResolvedValueOnce([
      { id: "h1", kind: "team", team: "Fuego", team_color: "#E5484D", team_only: true, title: "Meet at the bar", body: null, url: null, publish_at: "2026-11-27T17:00:00Z", created_at: "2026-11-27T16:00:00Z", sent_at: null, announcement_deliveries: [] },
      { id: "h2", kind: "team", team: "Agua", team_color: null, team_only: false, title: "Agua leads", body: null, url: null, publish_at: "2026-11-27T17:00:00Z", created_at: "2026-11-27T16:00:00Z", sent_at: null, announcement_deliveries: [] },
    ]);
    renderPanel(page(), api);
    await screen.findByText("120 phones");
    await user.click(screen.getByText("History"));
    const marks = [...screen.getByRole("list").querySelectorAll("[data-history-kind]")];
    expect(marks.map((el) => el.textContent)).toEqual(["Fuego only ·", "Agua ·"]);
    expect(marks[0]).toHaveStyle({ color: "#E5484D" });
  });

  it("explains a typed announcement refused by a festival backend that is still at schema 9", async () => {
    const { OrganizerApiError } = await import("@/lib/public/organizer-api");
    const error = new OrganizerApiError("invalid", 400, "raw", "PGRST204", "kind_unsupported");
    expect(describeError(error)).toMatch(/out of date: run the latest setup SQL/);
  });

  it("schedules for later with a future time and lets the organizer delete it", async () => {
    const user = userEvent.setup();
    const { api, mocks } = fakeApi(signed);
    renderPanel(page(), api);
    await screen.findByText("120 phones");
    await user.click(screen.getByText("New announcement"));
    await user.type(screen.getByLabelText("Title"), "Afterparty");
    await user.click(screen.getByRole("radio", { name: "Schedule" }));
    const at = screen.getByLabelText("Send at");
    await user.clear(at);
    await user.type(at, "2099-01-02T22:30");
    await user.click(screen.getByRole("button", { name: "Schedule announcement" }));
    await waitFor(() => { expect(mocks.createAnnouncement).toHaveBeenCalled(); });
    expect((mocks.createAnnouncement.mock.calls[0]?.[0] as { publish_at: string }).publish_at).toBe(new Date("2099-01-02T22:30").toISOString());
    expect(fetch).not.toHaveBeenCalledWith(expect.stringContaining("/dispatch"), expect.anything());

    await user.click(screen.getByText("History"));
    const history = screen.getByRole("list");
    await user.click(within(history).getByRole("button", { name: "Delete “Afterparty”" }));
    // Not sent yet: deleting it just cancels it.
    expect(screen.getByText("It won't be sent.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => { expect(mocks.deleteAnnouncement).toHaveBeenCalledWith("n3"); });
  });

  it("deletes a SENT announcement too, after warning it leaves every phone's inbox", async () => {
    const user = userEvent.setup();
    const { api, mocks } = fakeApi(signed);
    renderPanel(page(), api);
    await user.click(await screen.findByText("History"));
    const history = await screen.findByRole("list");
    await user.click(within(history).getByRole("button", { name: "Delete “Doors open”" }));
    expect(screen.getByText(/disappears from the announcements inbox on every phone/)).toBeInTheDocument();
    // Cancel keeps it.
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(mocks.deleteAnnouncement).not.toHaveBeenCalled();
    expect(within(history).getByText("Doors open")).toBeInTheDocument();

    await user.click(within(history).getByRole("button", { name: "Delete “Doors open”" }));
    await user.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => { expect(mocks.deleteAnnouncement).toHaveBeenCalledWith("n1"); });
    await waitFor(() => { expect(screen.queryByText("Doors open")).not.toBeInTheDocument(); });
  });

  it("says 'Sent to N phones.' when nothing failed", async () => {
    const user = userEvent.setup();
    vi.mocked(fetch).mockImplementation(async () => new Response(JSON.stringify({ ok: true, results: [{ id: "n3", sent: 120, failed: 0 }] }), { status: 200 }));
    const { api } = fakeApi(signed);
    renderPanel(page(), api);
    await screen.findByText("120 phones");
    await user.click(screen.getByText("New announcement"));
    await user.type(screen.getByLabelText("Title"), "Hi");
    await user.click(screen.getByRole("button", { name: "Send to all subscribers" }));
    await waitFor(() => { expect(toast.success).toHaveBeenCalledWith("Sent to 120 phones."); });
  });

  it("reports the result as complete Spanish sentences", async () => {
    const user = userEvent.setup();
    await act(async () => { await activateEditorLocale("es"); });
    try {
      const { api } = fakeApi(signed);
      renderPanel(page(), api);
      await screen.findByText("120 móviles");
      await user.click(screen.getByText("Nuevo aviso"));
      await user.type(screen.getByLabelText("Título"), "Hola");
      await user.click(screen.getByRole("button", { name: "Enviar a todos los suscriptores" }));
      await waitFor(() => { expect(toast.success).toHaveBeenCalledWith("Enviado. 118 entregados, 2 han fallado."); });
    } finally {
      await act(async () => { await activateEditorLocale("en"); });
    }
  });

  it("sends nothing without a published app address: saves for the app's timer and points admins to Admin → App backend", async () => {
    const user = userEvent.setup();
    const { api, mocks } = fakeApi(signed);
    // A valid https canonical URL is NOT a target any more.
    renderPanel(page({ app_published_url: undefined }), api);
    await screen.findByText("120 phones");

    await user.click(screen.getByText("Subscribers"));
    expect(screen.getByText(/Set the published app address in Admin → App backend/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Clean stale subscriptions" })).toBeDisabled();

    await user.click(screen.getByText("New announcement"));
    await user.type(screen.getByLabelText("Title"), "Hi");
    await user.click(screen.getByRole("button", { name: "Send to all subscribers" }));
    await waitFor(() => { expect(mocks.createAnnouncement).toHaveBeenCalled(); });
    await waitFor(() => {
      expect(toast.message).toHaveBeenCalledWith("Saved. The app sends it within a minute.", { description: expect.stringMatching(/Set the published app address in Admin → App backend/) });
    });
    expect(mocks.accessToken).not.toHaveBeenCalled();
    expect(dispatchCalls()).toHaveLength(0);
  });

  it("tells an organizer who is not an admin to ask an admin for the address", async () => {
    useAuthStore.setState({ isAdmin: false });
    const user = userEvent.setup();
    const { api } = fakeApi(signed);
    renderPanel(page({ app_published_url: "" }), api);
    await screen.findByText("120 phones");
    await user.click(screen.getByText("New announcement"));
    expect(screen.getByText(/Ask a Social Dance Central admin to set the published app address/)).toBeInTheDocument();
  });

  it("sends the sign-in only to the published app address, never to a different canonical URL (send now and clean)", async () => {
    const user = userEvent.setup();
    const { api, mocks } = fakeApi(signed);
    // A page editor repointed the canonical URL to an attacker's https site.
    renderPanel(page({ canonical_url: "https://evil.test/" }), api);
    await screen.findByText("120 phones");

    await user.click(screen.getByText("New announcement"));
    await user.type(screen.getByLabelText("Title"), "Hi");
    await user.click(screen.getByRole("button", { name: "Send to all subscribers" }));
    await waitFor(() => { expect(dispatchCalls()).toHaveLength(1); });
    expect(String(dispatchCalls()[0]?.[0])).toBe("https://app.festival.test/api/v1/announcements/dispatch");

    await user.click(screen.getByText("Subscribers"));
    await user.click(screen.getByRole("button", { name: "Clean stale subscriptions" }));
    await waitFor(() => { expect(dispatchCalls()).toHaveLength(2); });
    expect(String(dispatchCalls()[1]?.[0])).toBe("https://app.festival.test/api/v1/push/prune");
    expect(mocks.accessToken).toHaveBeenCalledTimes(2);
    expect(fetch).not.toHaveBeenCalledWith(expect.stringContaining("evil.test"), expect.anything());
  });

  it("refuses a plain http published app address and never sends the sign-in", async () => {
    const user = userEvent.setup();
    const { api, mocks } = fakeApi(signed);
    renderPanel(page({ app_published_url: "http://app.festival.test", canonical_url: "http://app.festival.test/" }), api);
    await screen.findByText("120 phones");
    await user.click(screen.getByText("Subscribers"));
    expect(screen.getByRole("button", { name: "Clean stale subscriptions" })).toBeDisabled();
    await user.click(screen.getByText("New announcement"));
    await user.type(screen.getByLabelText("Title"), "Hi");
    await user.click(screen.getByRole("button", { name: "Send to all subscribers" }));
    await waitFor(() => { expect(toast.message).toHaveBeenCalledWith("Saved. The app sends it within a minute.", expect.anything()); });
    expect(mocks.accessToken).not.toHaveBeenCalled();
    expect(dispatchCalls()).toHaveLength(0);
  });

  it("drops #619's per-browser address confirmations", async () => {
    window.localStorage.setItem(`sdc-editor:app-origin:${BACKEND_URL}`, "https://app.festival.test");
    window.localStorage.setItem("sdc-editor:other", "kept");
    const { api } = fakeApi(signed);
    renderPanel(page(), api);
    await screen.findByText("120 phones");
    expect(window.localStorage.getItem(`sdc-editor:app-origin:${BACKEND_URL}`)).toBeNull();
    expect(window.localStorage.getItem("sdc-editor:other")).toBe("kept");
  });

  it("describeError: the error's own message, else a TRANSLATED fallback (never a hard-coded English one)", async () => {
    expect(describeError(new Error("HTTP 500"))).toBe("HTTP 500");
    expect(describeError(new Error(""), "Plan B")).toBe("Plan B");
    expect(describeError("boom", "Plan B")).toBe("Plan B");
    expect(describeError({})).toBe("Something went wrong.");
    await activateEditorLocale("es");
    try {
      expect(describeError(undefined)).toBe("Algo ha fallado.");
    } finally {
      await activateEditorLocale("en");
    }
  });

  it("only accepts an https origin as the published app", () => {
    expect(resolveSendTarget("https://app.festival.test/")).toEqual({ status: "ready", origin: "https://app.festival.test" });
    expect(resolveSendTarget(undefined)).toEqual({ status: "unset" });
    expect(resolveSendTarget("")).toEqual({ status: "unset" });
    expect(resolveSendTarget("http://app.festival.test")).toEqual({ status: "unset" });
    expect(resolveSendTarget("ftp://app.festival.test")).toEqual({ status: "unset" });
    expect(resolveSendTarget("javascript:alert(1)")).toEqual({ status: "unset" });
    expect(resolveSendTarget("https://app.festival.test/a?b=1")).toEqual({ status: "unset" });
    expect(resolveSendTarget("not a url")).toEqual({ status: "unset" });
  });

  it("has no axe violations", async () => {
    const { api } = fakeApi(signed);
    const { container } = renderPanel(page(), api);
    await screen.findByText("120 phones");
    expect(await axe(container)).toHaveNoViolations();
  });
});
