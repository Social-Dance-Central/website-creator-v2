/**
 * NotificationsPanel keeps ONE organizer client (and one announcements load) while
 * unrelated page fields change. The wristband address saves while typing, so a client
 * rebuilt on every page change refetched announcements and push stats per keystroke.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { NotificationsPanel } from "../NotificationsPanel";
import { useAuthStore } from "@/store/auth-store";
import { festivalOrganizerApi, resetFestivalOrganizerClients } from "@/hooks/editor/use-festival-organizer";
import type * as OrganizerApiModule from "@/lib/public/organizer-api";
import type { OrganizerApi, OrganizerSession } from "@/lib/public/organizer-api";
import type { Page } from "@/types";

const signed: OrganizerSession = { accessToken: "t", refreshToken: "r", expiresAt: 9e9, email: "org@fest.test" };

const created = vi.hoisted(() => ({ calls: 0, pushStats: vi.fn(), listAnnouncements: vi.fn() }));

vi.mock("@/lib/public/organizer-api", async (importOriginal) => {
  const original = await importOriginal<typeof OrganizerApiModule>();
  return {
    ...original,
    createOrganizerApi: vi.fn(() => {
      created.calls += 1;
      return {
        session: signed,
        onSession: () => () => undefined,
        accessToken: vi.fn(async () => "t"),
        pushStats: created.pushStats,
        listAnnouncements: created.listAnnouncements,
        listCodes: vi.fn(async () => []),
        listAttendees: vi.fn(async () => []),
      } as unknown as OrganizerApi;
    }),
  };
});

const page = (over: Partial<Page> = {}) =>
  ({
    id: "p1",
    title: "Festival",
    app_mode: true,
    app_notifications: true,
    app_wristbands: true,
    app_backend_url: "https://abcdefghijklmnopqrst.supabase.co",
    app_backend_anon_key: "sb_publishable_anon",
    app_push_public_key: "B" + "A".repeat(86),
    canonical_url: "https://app.festival.test/",
    ...over,
  }) as unknown as Page;

beforeEach(() => {
  // The editor keeps one organizer client per festival project for the session (shared with Schedule → Teams).
  resetFestivalOrganizerClients();
  // The subscriber count is a section summary inside the Notifications group: start it open.
  window.localStorage.setItem("editor:panel:notifications:open", "notifications");
  created.calls = 0;
  created.pushStats.mockReset().mockResolvedValue({ subscribers: 120, stale: 0 });
  created.listAnnouncements.mockReset().mockResolvedValue([]);
  useAuthStore.setState({ isAdmin: true, user: { id: "u1", email: "admin@fest.test" } } as never);
});

describe("NotificationsPanel organizer client lifetime", () => {
  it("does not rebuild the client or refetch when an unrelated page field changes", async () => {
    const { rerender } = render(<NotificationsPanel page={page()} updatePage={vi.fn()} />);
    expect(await screen.findByText("120 phones")).toBeInTheDocument();
    expect(created.calls).toBe(1);
    expect(created.pushStats).toHaveBeenCalledTimes(1);
    expect(created.listAnnouncements).toHaveBeenCalledTimes(1);

    // Each keystroke in the wristband address produces a new page object.
    for (const typed of ["h", "ht", "htt", "https://s"]) {
      rerender(<NotificationsPanel page={page({ app_wristband_url: typed })} updatePage={vi.fn()} />);
    }
    expect(created.calls).toBe(1);
    expect(created.pushStats).toHaveBeenCalledTimes(1);
    expect(created.listAnnouncements).toHaveBeenCalledTimes(1);
  });

  it("shares one client per festival project across mounts (the Schedule tab signs in with the same one)", async () => {
    const first = render(<NotificationsPanel page={page()} updatePage={vi.fn()} />);
    await screen.findByText("120 phones");
    first.unmount();
    render(<NotificationsPanel page={page()} updatePage={vi.fn()} />);
    await screen.findByText("120 phones");
    expect(created.calls).toBe(1);
    expect(festivalOrganizerApi({ url: "https://abcdefghijklmnopqrst.supabase.co", anonKey: "sb_publishable_anon" })).toBe(festivalOrganizerApi({ url: "https://abcdefghijklmnopqrst.supabase.co", anonKey: "sb_publishable_anon" }));
  });

  it("does build a new client when the festival project itself changes", async () => {
    const { rerender } = render(<NotificationsPanel page={page()} updatePage={vi.fn()} />);
    await screen.findByText("120 phones");
    rerender(<NotificationsPanel page={page({ app_backend_url: "https://zzzzzzzzzzzzzzzzzzzz.supabase.co" })} updatePage={vi.fn()} />);
    await screen.findByText("120 phones");
    expect(created.calls).toBe(2);
    expect(created.pushStats).toHaveBeenCalledTimes(2);
  });
});
