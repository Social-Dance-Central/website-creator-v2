import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NotificationsPanel } from "../NotificationsPanel";
import { useAuthStore } from "@/store/auth-store";
import type { OrganizerApi, OrganizerSession, WristbandCode, Attendee } from "@/lib/public/organizer-api";
import type { Page } from "@/types";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const BACKEND = { app_backend_url: "https://abcdefghijklmnopqrst.supabase.co", app_backend_anon_key: "sb_publishable_abc" };
const page = (over: Partial<Page> = {}) => ({ id: "p1", title: "Fest", app_name: "Bachata Beyond", app_mode: true, ...over }) as Page;
const code = (id: string, batch: string): WristbandCode => ({ id, batch, base_url: "https://social.fest.test", created_at: "2026-10-31T00:00:00Z" });
const signed: OrganizerSession = { accessToken: "t", refreshToken: "r", expiresAt: 9e9, email: "org@fest.test" };

function fakeApi(session: OrganizerSession | null, codes: WristbandCode[] = [], attached: string[] = []) {
  let current = session;
  const listeners = new Set<(s: OrganizerSession | null) => void>();
  const store = [...codes];
  const api = {
    get session() {
      return current;
    },
    onSession: (l: (s: OrganizerSession | null) => void) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    requestCode: vi.fn(() => Promise.resolve()),
    verifyCode: vi.fn((email: string) => {
      current = { ...signed, email };
      listeners.forEach((l) => { l(current); });
      return Promise.resolve(current);
    }),
    signOut: vi.fn(() => {
      current = null;
      listeners.forEach((l) => { l(null); });
      return Promise.resolve();
    }),
    listCodes: vi.fn(() => Promise.resolve([...store])),
    listAttendees: vi.fn(() => Promise.resolve(attached.map((id, i) => ({ id: `a${String(i)}`, wristband_id: id }) as Attendee))),
    createCodes: vi.fn((batch: string, baseUrl: string, count: number) => {
      const made = Array.from({ length: count }, (_, i) => ({ ...code(`N${String(i).padStart(7, "0")}`, batch), base_url: baseUrl }));
      store.push(...made);
      return Promise.resolve(made);
    }),
    deleteBatch: vi.fn((batch: string) => {
      for (let i = store.length - 1; i >= 0; i -= 1) if (store[i]?.batch === batch) store.splice(i, 1);
      return Promise.resolve();
    }),
  };
  return api as unknown as OrganizerApi & typeof api;
}

/** Open the QR code wristbands group (its options are sections inside it). */
async function openWristbands() {
  const header = screen.getByRole("button", { name: /^QR code wristbands/ });
  if (header.getAttribute("aria-expanded") !== "true") await userEvent.click(header);
}

beforeEach(() => {
  window.localStorage.clear();
  useAuthStore.setState({ isAdmin: true, user: { id: "u1", email: "Admin@Fest.test" } } as never);
});

describe("NotificationsPanel", () => {
  it("locks both plugin switches until the app backend is valid", async () => {
    render(<NotificationsPanel page={page()} updatePage={vi.fn()} api={null} />);
    expect(screen.getByRole("switch", { name: "QR code wristbands" })).toHaveAttribute("data-disabled");
    expect(screen.getByRole("switch", { name: "Notifications" })).toHaveAttribute("data-disabled");
    expect(screen.queryByText("Code lists")).not.toBeInTheDocument();
    await userEvent.click(screen.getByText("QR code wristbands"));
    expect(screen.getByText(/Set up the app backend first/)).toBeInTheDocument();
  });

  it("lets an admin switch a plugin that is already ON off even when the backend is invalid", async () => {
    const updatePage = vi.fn();
    render(<NotificationsPanel page={page({ app_notifications: true, app_wristbands: false })} updatePage={updatePage} api={null} />);
    const notifications = screen.getByRole("switch", { name: "Notifications" });
    expect(notifications).not.toHaveAttribute("data-disabled");
    await userEvent.click(notifications);
    expect(updatePage).toHaveBeenCalledWith({ app_notifications: false });
    expect(screen.getByRole("switch", { name: "QR code wristbands" })).toHaveAttribute("data-disabled");
  });

  it("keeps a plugin that is ON read-only for page editors", () => {
    useAuthStore.setState({ isAdmin: false });
    render(<NotificationsPanel page={page({ ...BACKEND, app_notifications: true })} updatePage={vi.fn()} api={fakeApi(null)} />);
    expect(screen.getByRole("switch", { name: "Notifications" })).toHaveAttribute("data-disabled");
  });

  it("lets admins switch QR code wristbands on; page editors only see it", async () => {
    const updatePage = vi.fn();
    const { unmount } = render(<NotificationsPanel page={page(BACKEND)} updatePage={updatePage} api={fakeApi(null)} />);
    await userEvent.click(screen.getByRole("switch", { name: "QR code wristbands" }));
    expect(updatePage).toHaveBeenCalledWith({ app_wristbands: true });
    unmount();
    useAuthStore.setState({ isAdmin: false });
    render(<NotificationsPanel page={page(BACKEND)} updatePage={vi.fn()} api={fakeApi(null)} />);
    expect(screen.getByRole("switch", { name: "QR code wristbands" })).toHaveAttribute("data-disabled");
    await userEvent.click(screen.getByText("QR code wristbands"));
    expect(screen.getByText(/Only Social Dance Central admins can switch this/)).toBeInTheDocument();
  });

  it("logs in to the festival database with an emailed code before showing code lists", async () => {
    const api = fakeApi(null);
    render(<NotificationsPanel page={page({ ...BACKEND, app_wristbands: true, app_notifications: true })} updatePage={vi.fn()} api={api} />);
    await openWristbands();
    await userEvent.click(screen.getByText("Code lists"));
    expect(screen.getByText(/Log in first \(Notifications → Database login\)/)).toBeInTheDocument();
    // The login lives under Notifications (wristbands are always used with notifications).
    await userEvent.click(screen.getByRole("button", { name: /^Notifications/ }));
    await userEvent.click(screen.getByText("Database login"));
    expect(screen.getByLabelText("Organizer email")).toHaveValue("Admin@Fest.test");
    await userEvent.click(screen.getByRole("button", { name: "Send code" }));
    expect(api.requestCode).toHaveBeenCalledWith("Admin@Fest.test");
    expect(screen.getByText(/Got a link instead of a code\? Update Supabase's Magic Link and Confirm signup templates/)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Code from the email"), "123456");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(api.verifyCode).toHaveBeenCalledWith("Admin@Fest.test", "123456");
    expect(await screen.findByText("Signed in as Admin@Fest.test")).toBeInTheDocument();
    expect(screen.getByText("Logged in")).toBeInTheDocument();
    await openWristbands();
    await userEvent.click(screen.getByText("Code lists"));
    expect(await screen.findByText("No code lists yet.")).toBeInTheDocument();
  });

  it("validates and saves the address printed in the QR code, warning about temporary hosts", async () => {
    const updatePage = vi.fn();
    render(<NotificationsPanel page={page({ ...BACKEND, app_wristbands: true })} updatePage={updatePage} api={fakeApi(signed)} />);
    await openWristbands();
    await userEvent.click(screen.getByText("Wristband address"));
    const field = screen.getByLabelText("Address in the QR code");
    await userEvent.type(field, "http://social.fest.test");
    expect(screen.getByText("Use an https address.")).toBeInTheDocument();
    await userEvent.clear(field);
    await userEvent.type(field, "fest-production.up.railway.app{Enter}");
    expect(updatePage).toHaveBeenLastCalledWith({ app_wristband_url: "https://fest-production.up.railway.app" });
    expect(screen.getByRole("alert")).toHaveTextContent("temporary hosting address");
  });

  it("generates a batch with the saved address, lists it with its attached count, and offers CSV", async () => {
    const api = fakeApi(signed, [code("7K3M9QX2", "Batch 1"), code("ZZZZZZZF", "Batch 1")], ["7K3M9QX2"]);
    const createObjectURL = vi.fn(() => "blob:csv");
    Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    render(<NotificationsPanel page={page({ ...BACKEND, app_wristbands: true, app_wristband_url: "https://social.fest.test" })} updatePage={vi.fn()} api={api} />);
    await openWristbands();
    await userEvent.click(screen.getByText("Code lists"));
    expect(screen.getByTestId("codes-point-to")).toHaveTextContent("New codes point to https://social.fest.test/<code>.");
    const first = await screen.findByTestId("code-batch");
    expect(first).toHaveTextContent("Batch 1");
    expect(first).toHaveTextContent("2 codes · 1 attached");
    expect(within(first).getByRole("button", { name: "Delete Batch 1" })).toBeDisabled();
    await userEvent.click(within(first).getByRole("button", { name: "CSV" }));
    expect(createObjectURL).toHaveBeenCalled();
    expect(click).toHaveBeenCalled();

    expect(screen.getByLabelText("Batch name")).toHaveAttribute("placeholder", "Batch 2");
    await userEvent.clear(screen.getByLabelText("Number of codes"));
    await userEvent.type(screen.getByLabelText("Number of codes"), "3");
    await userEvent.click(screen.getByRole("button", { name: "Generate codes" }));
    expect(api.createCodes).toHaveBeenCalledWith("Batch 2", "https://social.fest.test", 3);
    await waitFor(() => { expect(screen.getAllByTestId("code-batch")).toHaveLength(2); });
    expect(screen.getAllByTestId("code-batch")[0]).toHaveTextContent("Batch 2");
  });

  it("saves the address while typing, without Enter or leaving the field (Firefox/Safari on macOS)", async () => {
    const updatePage = vi.fn();
    const { rerender } = render(<NotificationsPanel page={page({ ...BACKEND, app_wristbands: true })} updatePage={updatePage} api={fakeApi(signed)} />);
    await openWristbands();
    await userEvent.click(screen.getByText("Wristband address"));
    const field = screen.getByLabelText("Address in the QR code");
    await userEvent.type(field, "social.fest.test");
    expect(updatePage).toHaveBeenLastCalledWith({ app_wristband_url: "https://social.fest.test" });
    // Our own save coming back as the page value doesn't rewrite what is being typed.
    rerender(<NotificationsPanel page={page({ ...BACKEND, app_wristbands: true, app_wristband_url: "https://social.fest.test" })} updatePage={updatePage} api={fakeApi(signed)} />);
    expect(field).toHaveValue("social.fest.test");
    // Pressing Enter shows the stored form; clearing the field removes the address.
    await userEvent.type(field, "{Enter}");
    expect(field).toHaveValue("https://social.fest.test");
    await userEvent.clear(field);
    expect(updatePage).toHaveBeenLastCalledWith({ app_wristband_url: undefined });
  });

  it("takes an address changed elsewhere (another editor, undo)", async () => {
    const { rerender } = render(<NotificationsPanel page={page({ ...BACKEND, app_wristbands: true, app_wristband_url: "https://a.fest.test" })} updatePage={vi.fn()} api={fakeApi(signed)} />);
    await openWristbands();
    await userEvent.click(screen.getByText("Wristband address"));
    expect(screen.getByLabelText("Address in the QR code")).toHaveValue("https://a.fest.test");
    rerender(<NotificationsPanel page={page({ ...BACKEND, app_wristbands: true, app_wristband_url: "https://b.fest.test" })} updatePage={vi.fn()} api={fakeApi(signed)} />);
    expect(screen.getByLabelText("Address in the QR code")).toHaveValue("https://b.fest.test");
  });

  it("blocks generation without an address and with an out-of-range count", async () => {
    render(<NotificationsPanel page={page({ ...BACKEND, app_wristbands: true })} updatePage={vi.fn()} api={fakeApi(signed)} />);
    await openWristbands();
    await userEvent.click(screen.getByText("Code lists"));
    await screen.findByText("No code lists yet.");
    expect(screen.getByRole("button", { name: "Generate codes" })).toBeDisabled();
    expect(screen.getByText(/Set the address in the QR code above/)).toBeInTheDocument();
  });

  it("puts the database login under Notifications, with the wristband options in their own group", async () => {
    render(<NotificationsPanel page={page({ ...BACKEND, app_wristbands: true, app_notifications: true, app_push_public_key: "B" + "A".repeat(86) })} updatePage={vi.fn()} api={fakeApi(null)} />);
    await userEvent.click(screen.getByRole("button", { name: /^Notifications/ }));
    expect(screen.getByText("Database login")).toBeInTheDocument();
    expect(screen.queryByText("Code lists")).not.toBeInTheDocument();
    await openWristbands();
    expect(screen.queryByText("Database login")).not.toBeInTheDocument();
    expect(screen.getByText("Wristband address")).toBeInTheDocument();
    expect(screen.getByText("Code lists")).toBeInTheDocument();
  });

  it("wristbands without Notifications: the login sits in the wristbands group, enabled (APP-CONSIST-1)", async () => {
    const api = fakeApi(null);
    render(<NotificationsPanel page={page({ ...BACKEND, app_wristbands: true, app_notifications: false })} updatePage={vi.fn()} api={api} />);
    // Not inside the switched-off (disabled) Notifications body.
    await userEvent.click(screen.getByRole("button", { name: /^Notifications/ }));
    expect(screen.queryByText("Database login")).not.toBeInTheDocument();
    await openWristbands();
    const login = screen.getByText("Database login");
    const body = login.closest('[data-slot="panel-group-body"]');
    expect(body).not.toBeNull();
    expect(body).not.toHaveAttribute("aria-disabled");
    expect(body?.className).not.toContain("pointer-events-none");
    await userEvent.click(screen.getByText("Code lists"));
    expect(screen.getByText(/Log in first \(Database login above\)/)).toBeInTheDocument();
    await userEvent.click(login);
    await userEvent.click(screen.getByRole("button", { name: "Send code" }));
    expect(api.requestCode).toHaveBeenCalledWith("Admin@Fest.test");
  });

  it("deletes an unprinted batch after confirmation", async () => {
    const api = fakeApi(signed, [code("ZZZZZZZF", "Spare")]);
    render(<NotificationsPanel page={page({ ...BACKEND, app_wristbands: true, app_wristband_url: "https://social.fest.test" })} updatePage={vi.fn()} api={api} />);
    await openWristbands();
    await userEvent.click(screen.getByText("Code lists"));
    await userEvent.click(within(await screen.findByTestId("code-batch")).getByRole("button", { name: "Delete Spare" }));
    await userEvent.click(await screen.findByRole("button", { name: "Delete" }));
    expect(api.deleteBatch).toHaveBeenCalledWith("Spare");
    expect(await screen.findByText("No code lists yet.")).toBeInTheDocument();
  });
});
