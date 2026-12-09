import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import TicketStoreEditor from "../TicketStoreEditor";
import type * as DoorListModule from "@/lib/editor/ticket-door-list";

const { previewMock, doorListMock } = vi.hoisted(() => ({ previewMock: vi.fn(), doorListMock: vi.fn() }));
vi.mock("@/lib/editor/ticket-database", () => ({ previewTicketEmail: previewMock }));
vi.mock("@/lib/editor/ticket-door-list", async (importOriginal) => ({
  ...(await importOriginal<typeof DoorListModule>()),
  fetchDoorList: doorListMock,
}));

describe("TicketStoreEditor", () => {
  it("starts a new section with one pass and euros", () => {
    const onContentChange = vi.fn();
    render(<TicketStoreEditor sectionId="s1" content={{}} onContentChange={onContentChange} />);
    expect(onContentChange).toHaveBeenCalledWith({
      ticket_passes: [expect.objectContaining({ id: expect.stringMatching(/^pass-[a-z0-9]{1,6}$/), name: "Full pass", price: 15000, pass_kind: "Full" })],
      ticket_currency: "eur",
      ticket_max_tickets: 10,
    });
  });

  it("keeps an existing section as it is, stores prices in cents and keeps each pass id", () => {
    const onContentChange = vi.fn();
    const content = { ticket_passes: [{ id: "pass-abc123", name: "Full pass", price: 15000 }] };
    render(<TicketStoreEditor sectionId="s1" content={content} onContentChange={onContentChange} />);
    expect(onContentChange).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Price of pass 1"), { target: { value: "149,90" } });
    expect(onContentChange).toHaveBeenLastCalledWith({ ticket_passes: [{ id: "pass-abc123", name: "Full pass", price: 14990, capacity: null }] });
    fireEvent.change(screen.getByLabelText("Seats of pass 1"), { target: { value: "120" } });
    expect(onContentChange).toHaveBeenLastCalledWith({ ticket_passes: [{ id: "pass-abc123", name: "Full pass", price: 15000, capacity: 120 }] });
    // Online seats: the web stops there; cash passes still count toward Seats only.
    fireEvent.change(screen.getByLabelText("Online seats of pass 1"), { target: { value: "100" } });
    expect(onContentChange).toHaveBeenLastCalledWith({ ticket_passes: [{ id: "pass-abc123", name: "Full pass", price: 15000, capacity: null, online_capacity: 100 }] });
  });

  it("passes fees on with the recommended Stripe + €0.50 value, editable", () => {
    const onContentChange = vi.fn();
    const content = { ticket_passes: [{ id: "pass-abc123", name: "Full pass", price: 15000 }], ticket_currency: "eur" };
    const { rerender } = render(<TicketStoreEditor sectionId="s1" content={content} onContentChange={onContentChange} />);
    fireEvent.click(screen.getByRole("switch", { name: "Pass fees on to buyers" }));
    expect(onContentChange).toHaveBeenLastCalledWith({ ticket_pass_fees: true, ticket_booking_fee_percent: 1.53, ticket_booking_fee_fixed: 77 });
    rerender(<TicketStoreEditor sectionId="s1" content={{ ...content, ticket_pass_fees: true, ticket_booking_fee_percent: 3, ticket_booking_fee_fixed: 100 }} onContentChange={onContentChange} />);
    expect(screen.getByText(/on a 150 EUR ticket the buyer pays 5.50 more/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Use recommended (1.53% + €0.77)" }));
    expect(onContentChange).toHaveBeenLastCalledWith({ ticket_booking_fee_percent: 1.53, ticket_booking_fee_fixed: 77 });
  });

  it("previews the ticket email the site sends, for these settings and the page's branding", async () => {
    previewMock.mockResolvedValue({ subject: "Your tickets for Bachata Fest", html: "<p>Hi Alex</p>" });
    const content = { ticket_passes: [{ id: "pass-abc123", name: "Full pass", price: 15000 }], ticket_event_name: "Bachata Fest" };
    render(<TicketStoreEditor sectionId="s1" pageId="page-1" emailPage={{ title: "Fest", color_primary: "#F97316" }} content={content} onContentChange={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Preview email" }));
    expect(await screen.findByTitle("Ticket email preview")).toHaveAttribute("srcdoc", "<p>Hi Alex</p>");
    expect(screen.getByText(/Subject: Your tickets for Bachata Fest/)).toBeInTheDocument();
    expect(previewMock).toHaveBeenCalledWith("page-1", { title: "Fest", color_primary: "#F97316" }, { id: "s1", content });
  });

  it("says why when the preview can't be made", async () => {
    previewMock.mockRejectedValue(new Error("Add at least one pass with a name and a price to preview the email."));
    render(<TicketStoreEditor sectionId="s1" pageId="page-1" content={{ ticket_passes: [] }} onContentChange={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Preview email" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Add at least one pass");
  });

  it("downloads the door list as CSV from the site's ticket database", async () => {
    doorListMock.mockResolvedValue([{ number: "K7QX3M9AB2", holderName: "Bea Buyer", holderEmail: null, passName: "Full pass", passKind: "Full", role: "Leader", status: "valid", checkedInAt: null, buyerName: "Bea", buyerEmail: "bea@fest.test", boughtAt: 0 }]);
    const createObjectURL = vi.fn(() => "blob:csv");
    Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    render(<TicketStoreEditor sectionId="s1" pageId="page-1" content={{ ticket_passes: [], ticket_event_name: "Bachata Fest" }} onContentChange={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Download CSV" }));
    await waitFor(() => { expect(click).toHaveBeenCalled(); });
    expect(doorListMock).toHaveBeenCalledWith("page-1", "s1");
    const anchor = click.mock.contexts[0];
    expect(anchor instanceof HTMLAnchorElement ? anchor.download : "").toMatch(/^door-list-bachata-fest-\d{4}-\d{2}-\d{2}\.csv$/);
    click.mockRestore();
  });

  it("opens the printable door list (PDF) in a new tab, or says why it can't", async () => {
    const tab = { location: { href: "" }, close: vi.fn() };
    const open = vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
    Object.assign(URL, { createObjectURL: vi.fn(() => "blob:sheet"), revokeObjectURL: vi.fn() });
    doorListMock.mockResolvedValue([]);
    render(<TicketStoreEditor sectionId="s1" pageId="page-1" content={{ ticket_passes: [] }} onContentChange={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "PDF (print)" }));
    await waitFor(() => { expect(tab.location.href).toBe("blob:sheet"); });
    doorListMock.mockRejectedValue(new Error("This site has no ticket database yet"));
    fireEvent.click(screen.getByRole("button", { name: "PDF (print)" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("no ticket database yet");
    expect(tab.close).toHaveBeenCalled();
    open.mockRestore();
  });
});

