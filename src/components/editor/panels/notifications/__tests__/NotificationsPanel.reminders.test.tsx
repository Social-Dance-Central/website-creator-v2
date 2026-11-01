import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NotificationsPanel } from "../NotificationsPanel";
import { useAuthStore } from "@/store/auth-store";
import type { Page } from "@/types";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const page = (over: Partial<Page> = {}) => ({
  id: "p1",
  title: "Fest",
  app_mode: true,
  app_notifications: true,
  app_backend_url: "https://abcdefghijklmnopqrst.supabase.co",
  app_backend_anon_key: "sb_publishable_abc",
  ...over,
}) as Page;

const OFF_NOTE = /Session reminders are off until the festival time zone is set/;

beforeEach(() => {
  useAuthStore.setState({ isAdmin: true, user: { id: "u1", email: "admin@fest.test" } } as never);
});

describe("NotificationsPanel session reminders note", () => {
  it("says reminders are off while the festival time zone is unset", async () => {
    render(<NotificationsPanel page={page()} updatePage={vi.fn()} api={null} />);
    await userEvent.click(screen.getByRole("button", { name: /^Notifications/ }));
    expect(screen.getByText(OFF_NOTE)).toBeInTheDocument();
  });

  it("drops the note once a time zone is set", async () => {
    render(<NotificationsPanel page={page({ app_timezone: "Europe/Madrid" })} updatePage={vi.fn()} api={null} />);
    await userEvent.click(screen.getByRole("button", { name: /^Notifications/ }));
    expect(screen.getByText(/reminders 10 minutes before bookmarked sessions/)).toBeInTheDocument();
    expect(screen.queryByText(OFF_NOTE)).not.toBeInTheDocument();
  });
});
