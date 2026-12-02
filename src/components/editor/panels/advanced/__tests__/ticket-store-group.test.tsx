import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PanelList } from "@/components/editor/shared/PanelList";
import { buildTicketStoreGroup } from "../ticket-store-group";
import { provisionTicketDatabase } from "@/lib/editor/ticket-database";
import type { Page } from "@/types";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/editor/ticket-database", () => ({ provisionTicketDatabase: vi.fn() }));

const DB = "libsql://sdc-tickets-p1-org.aws-eu-west-1.turso.io";

function renderGroup(overrides: Partial<Page> = {}, updatePage = vi.fn()) {
  const page = { id: "p1", app_tickets: true, ...overrides } as unknown as Page;
  const group = buildTicketStoreGroup(page, updatePage);
  if (group) render(<PanelList scope="ticket-store-test">{group}</PanelList>);
  return { updatePage, group };
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
});

describe("Ticket store group", () => {
  it("only shows with the Ticket store plugin switched on", () => {
    expect(renderGroup({ app_tickets: false }).group).toBeNull();
  });

  it("creates the database, saves its address and shows the token once", async () => {
    vi.mocked(provisionTicketDatabase).mockResolvedValue({ name: "sdc-tickets-p1", url: DB, token: "db-token-123", created: true });
    const { updatePage } = renderGroup({ canonical_url: "https://fest.example/" });
    await userEvent.click(screen.getByText("Ticket store"));
    expect(screen.getByText(/https:\/\/fest.example\/api\/v1\/tickets\/stripe-webhook/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Create database" }));
    await waitFor(() => { expect(updatePage).toHaveBeenCalledWith({ ticket_db_url: DB }); });
    expect(provisionTicketDatabase).toHaveBeenCalledWith("p1", { rotate: false });
    expect(screen.getByDisplayValue("db-token-123")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "I saved it in Railway" }));
    expect(screen.queryByDisplayValue("db-token-123")).not.toBeInTheDocument();
  });

  it("mints a new token, or replaces every token after a confirmation", async () => {
    vi.mocked(provisionTicketDatabase).mockResolvedValue({ name: "sdc-tickets-p1", url: DB, token: "t2", created: false });
    const { updatePage } = renderGroup({ ticket_db_url: DB });
    await userEvent.click(screen.getByText("Ticket store"));
    expect(screen.getByText(DB)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "New token" }));
    await waitFor(() => { expect(screen.getByDisplayValue("t2")).toBeInTheDocument(); });
    expect(updatePage).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "I saved it in Railway" }));
    await userEvent.click(screen.getByRole("button", { name: "Replace every token" }));
    await userEvent.click(screen.getByRole("button", { name: "Replace tokens" }));
    await waitFor(() => { expect(provisionTicketDatabase).toHaveBeenLastCalledWith("p1", { rotate: true }); });
  });

  it("reports a failure and keeps the page unchanged", async () => {
    const { toast } = await import("sonner");
    vi.mocked(provisionTicketDatabase).mockRejectedValue(new Error("Ticket databases are not set up on this editor"));
    const { updatePage } = renderGroup();
    await userEvent.click(screen.getByText("Ticket store"));
    await userEvent.click(screen.getByRole("button", { name: "Create database" }));
    await waitFor(() => { expect(toast.error).toHaveBeenCalled(); });
    expect(updatePage).not.toHaveBeenCalled();
  });

  it("saves only a publishable key, refuses a secret one, and asks for the account with Connect", async () => {
    const { updatePage } = renderGroup({ ticket_db_url: DB });
    await userEvent.click(screen.getByText("Ticket store"));
    const key = screen.getByLabelText("Publishable key");
    fireEvent.change(key, { target: { value: "sk_live_abcdefghijklmnop" } });
    expect(screen.getByText(/That is a SECRET key/)).toBeInTheDocument();
    expect(updatePage).not.toHaveBeenCalled();
    fireEvent.change(key, { target: { value: "pk_live_abcdefghijklmnop" } });
    expect(updatePage).toHaveBeenLastCalledWith({ ticket_stripe_publishable_key: "pk_live_abcdefghijklmnop" });
    await userEvent.click(screen.getByRole("radio", { name: "Stripe Connect" }));
    expect(updatePage).toHaveBeenLastCalledWith({ ticket_stripe_mode: "connect" });
  });

  it("shows the connected account and fee with Connect", async () => {
    const { updatePage } = renderGroup({ ticket_db_url: DB, ticket_stripe_mode: "connect" });
    await userEvent.click(screen.getByText("Ticket store"));
    fireEvent.change(screen.getByLabelText("Connected account"), { target: { value: "acct_1Fest" } });
    expect(updatePage).toHaveBeenLastCalledWith({ ticket_stripe_account: "acct_1Fest" });
    fireEvent.change(screen.getByLabelText("Fee %"), { target: { value: "2.5" } });
    expect(updatePage).toHaveBeenLastCalledWith({ ticket_fee_percent: 2.5 });
    expect(screen.getByText(/STRIPE_SECRET_KEY = OUR platform secret key/)).toBeInTheDocument();
    // The platform's publishable key is a Railway variable (same for every site), not a page field.
    expect(screen.queryByLabelText(/publishable key/i)).not.toBeInTheDocument();
    expect(screen.getByText(/goes in the site's Railway variables as STRIPE_PUBLISHABLE_KEY/)).toBeInTheDocument();
  });

  it("shows our Stripe Connect setup steps and downloads the organizer's guide", async () => {
    const createObjectURL = vi.fn(() => "blob:guide");
    const revokeObjectURL = vi.fn();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    renderGroup({ title: "Bachata Fest", ticket_stripe_mode: "connect", ticket_fee_fixed: 50, canonical_url: "https://fest.example/" });
    await userEvent.click(screen.getByText("Ticket store"));
    expect(screen.getByText("Setup guide: Stripe Connect")).toBeInTheDocument();
    expect(screen.getByText(/Send them the onboarding link/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Download organizer guide" }));
    await waitFor(() => { expect(createObjectURL).toHaveBeenCalledTimes(1); });
    const blob = (createObjectURL.mock.calls[0] as unknown as [Blob])[0];
    const text = await new Promise<string>((resolve) => { const r = new FileReader(); r.onload = () => { resolve(typeof r.result === "string" ? r.result : ""); }; r.readAsText(blob); });
    expect(text).toContain("Selling tickets on Bachata Fest");
    const anchor = click.mock.contexts[0];
    expect(anchor instanceof HTMLAnchorElement ? anchor.download : "").toBe("ticket-store-guide-bachata-fest-en.html");
    click.mockRestore();
  });
});

