/**
 * NotificationsPanel tests: the organizer sign-in, the subscribers card, composing
 * (send now → the published app's dispatch route; schedule → a future publish_at)
 * and the history, against a fake organizer API and a mocked published app.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "vitest-axe";
import "vitest-axe/extend-expect";
import { NotificationsPanel, publishedOrigin } from "../NotificationsPanel";
import type { Announcement, OrganizerApi, OrganizerSession } from "@/lib/public/organizer-api";
import type { Page } from "@/types";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), message: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const page = {
  id: "p1",
  title: "Festival",
  app_mode: true,
  app_notifications: true,
  app_backend_url: "https://abcdefghijklmnopqrst.supabase.co",
  app_backend_anon_key: "sb_publishable_anon",
  app_push_public_key: "B" + "A".repeat(86),
  canonical_url: "https://app.festival.test/",
} as unknown as Page;

function fakeApi(initialSession: OrganizerSession | null) {
  let session = initialSession;
  const listeners = new Set<(s: OrganizerSession | null) => void>();
  const announcements: Announcement[] = [
    { id: "n1", title: "Doors open", body: "Registration on the first floor.", url: null, publish_at: "2026-11-27T17:00:00Z", created_at: "2026-11-27T16:00:00Z", sent_at: "2026-11-27T17:00:10Z", announcement_deliveries: [{ sent: 118, failed: 2, finished_at: "2026-11-27T17:00:20Z" }] },
    { id: "n2", title: "Secret afterparty", body: null, url: "/schedule", publish_at: "2099-01-01T00:00:00Z", created_at: "2026-11-27T16:00:00Z", sent_at: null, announcement_deliveries: [] },
  ];
  const api = {
    get session() { return session; },
    onSession: (fn: (s: OrganizerSession | null) => void) => { listeners.add(fn); return () => listeners.delete(fn); },
    requestCode: vi.fn(async () => undefined),
    verifyCode: vi.fn(async (email: string) => {
      session = { accessToken: "tok", refreshToken: "r", expiresAt: 9e9, email };
      listeners.forEach((fn) => { fn(session); });
      return session;
    }),
    signOut: vi.fn(async () => { session = null; listeners.forEach((fn) => { fn(null); }); }),
    accessToken: vi.fn(async () => "tok"),
    pushStats: vi.fn(async () => ({ subscribers: 120, stale: 2 })),
    listAnnouncements: vi.fn(async () => [...announcements]),
    createAnnouncement: vi.fn(async (input: { title: string; body?: string | null; url?: string | null; publish_at?: string }) => {
      const row: Announcement = { id: `n${String(announcements.length + 1)}`, title: input.title.trim(), body: input.body ?? null, url: input.url ?? null, publish_at: input.publish_at ?? new Date().toISOString(), created_at: new Date().toISOString(), sent_at: null, announcement_deliveries: [] };
      announcements.unshift(row);
      return row;
    }),
    deleteAnnouncement: vi.fn(async (id: string) => { const i = announcements.findIndex((a) => a.id === id); if (i >= 0) announcements.splice(i, 1); }),
  };
  return { api: api as unknown as OrganizerApi, mocks: api, announcements };
}

const signed = (): OrganizerSession => ({ accessToken: "tok", refreshToken: "r", expiresAt: 9e9, email: "org@fest.test" });

beforeEach(() => {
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

describe("NotificationsPanel", () => {
  it("asks for the app backend when the page has none", () => {
    render(<NotificationsPanel page={{ ...page, app_backend_url: "" } as Page} />);
    expect(screen.getByText("Set up the app backend first")).toBeInTheDocument();
  });

  it("signs the organizer in with an emailed code", async () => {
    const user = userEvent.setup();
    const { api, mocks } = fakeApi(null);
    render(<NotificationsPanel page={page} api={api} />);
    await user.type(screen.getByLabelText("Email"), "org@fest.test");
    await user.click(screen.getByRole("button", { name: "Send code" }));
    expect(mocks.requestCode).toHaveBeenCalledWith("org@fest.test");
    await user.type(await screen.findByLabelText("Code"), "123456");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(mocks.verifyCode).toHaveBeenCalledWith("org@fest.test", "123456");
    expect(await screen.findByText("Signed in as org@fest.test")).toBeInTheDocument();
  });

  it("shows subscribers and history, sends now through the published app, and cleans stale subscriptions", async () => {
    const user = userEvent.setup();
    const { api, mocks } = fakeApi(signed());
    render(<NotificationsPanel page={page} api={api} />);
    // Groups start collapsed: the subscriber count shows in the group summary.
    expect(await screen.findByText("120 phones")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^History/ }));
    expect(screen.getByText("Doors open")).toBeInTheDocument();
    expect(screen.getByText(/118 delivered · 2 failed/)).toBeInTheDocument();
    expect(screen.getByText(/Scheduled for/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^New announcement/ }));
    await user.type(screen.getByLabelText("Title"), "Workshop moved");
    await user.type(screen.getByLabelText("Message"), "Room B");
    await user.click(screen.getByRole("button", { name: "Send to all subscribers" }));
    await waitFor(() => { expect(mocks.createAnnouncement).toHaveBeenCalledWith({ title: "Workshop moved", body: "Room B", url: "", publish_at: undefined }); });
    await waitFor(() => { expect(toast.success).toHaveBeenCalledWith("Sent to 118 phones (2 failed)."); });
    const dispatch = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.find((c) => String(c[0]).endsWith("/api/v1/announcements/dispatch"));
    expect(dispatch?.[0]).toBe("https://app.festival.test/api/v1/announcements/dispatch");
    expect((dispatch?.[1] as RequestInit).headers).toEqual({ Authorization: "Bearer tok" });

    await user.click(screen.getByRole("button", { name: /^Subscribers/ }));
    expect(screen.getByText("120")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clean stale subscriptions" }));
    await waitFor(() => { expect(toast.success).toHaveBeenCalledWith("Removed 2 stale subscriptions."); });
  });

  it("schedules for later with a future time and lets the organizer delete it", async () => {
    const user = userEvent.setup();
    const { api, mocks } = fakeApi(signed());
    render(<NotificationsPanel page={page} api={api} />);
    await screen.findByText("120 phones");
    await user.click(screen.getByRole("button", { name: /^New announcement/ }));
    await user.type(screen.getByLabelText("Title"), "Afterparty");
    await user.click(screen.getByRole("radio", { name: "Schedule" }));
    const at = screen.getByLabelText("Send at");
    await user.clear(at);
    await user.type(at, "2099-01-02T22:30");
    await user.click(screen.getByRole("button", { name: "Schedule announcement" }));
    await waitFor(() => { expect(mocks.createAnnouncement).toHaveBeenCalled(); });
    expect((mocks.createAnnouncement.mock.calls[0]?.[0] as { publish_at: string }).publish_at).toBe(new Date("2099-01-02T22:30").toISOString());
    expect(fetch).not.toHaveBeenCalledWith(expect.stringContaining("/dispatch"), expect.anything());

    await user.click(screen.getByRole("button", { name: /^History/ }));
    const history = screen.getByRole("list");
    await user.click(within(history).getByRole("button", { name: "Delete “Afterparty”" }));
    await waitFor(() => { expect(mocks.deleteAnnouncement).toHaveBeenCalledWith("n3"); });
  });

  it("explains when the site has no canonical URL (the app's timer sends instead)", async () => {
    const user = userEvent.setup();
    const { api } = fakeApi(signed());
    render(<NotificationsPanel page={{ ...page, canonical_url: "" } as Page} api={api} />);
    await screen.findByText("120 phones");
    await user.click(screen.getByRole("button", { name: /^New announcement/ }));
    await user.type(screen.getByLabelText("Title"), "Hi");
    await user.click(screen.getByRole("button", { name: "Send to all subscribers" }));
    await waitFor(() => { expect(toast.message).toHaveBeenCalledWith("Saved. The app sends it within a minute.", expect.anything()); });
    expect(publishedOrigin("https://app.festival.test/x")).toBe("https://app.festival.test");
    expect(publishedOrigin("not a url")).toBeNull();
  });

  it("has no axe violations", async () => {
    const { api } = fakeApi(signed());
    const { container } = render(<NotificationsPanel page={page} api={api} />);
    await screen.findByText("120 phones");
    expect(await axe(container)).toHaveNoViolations();
  });
});
