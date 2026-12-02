import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import TicketStoreEditor, { parsePrice } from "../TicketStoreEditor";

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
  });

  it("reads prices as authored", () => {
    expect(parsePrice("150")).toBe(15000);
    expect(parsePrice("0.5")).toBe(50);
    expect(parsePrice("1.234")).toBeNull();
    expect(parsePrice("abc")).toBeNull();
  });

  it("passes fees on with the recommended Stripe + €0.50 value, editable", () => {
    const onContentChange = vi.fn();
    const content = { ticket_passes: [{ id: "pass-abc123", name: "Full pass", price: 15000 }], ticket_currency: "eur" };
    const { rerender } = render(<TicketStoreEditor sectionId="s1" content={content} onContentChange={onContentChange} />);
    fireEvent.click(screen.getByRole("switch", { name: "Pass fees on to buyers" }));
    expect(onContentChange).toHaveBeenLastCalledWith({ ticket_pass_fees: true, ticket_booking_fee_percent: 1.5, ticket_booking_fee_fixed: 75 });
    rerender(<TicketStoreEditor sectionId="s1" content={{ ...content, ticket_pass_fees: true, ticket_booking_fee_percent: 3, ticket_booking_fee_fixed: 100 }} onContentChange={onContentChange} />);
    expect(screen.getByText(/on a 150 EUR ticket the buyer pays 5.50 more/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Use recommended (1.5% + €0.75)" }));
    expect(onContentChange).toHaveBeenLastCalledWith({ ticket_booking_fee_percent: 1.5, ticket_booking_fee_fixed: 75 });
  });
});
