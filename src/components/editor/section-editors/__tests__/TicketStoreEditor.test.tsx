import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import TicketStoreEditor, { parsePrice } from "../TicketStoreEditor";

describe("TicketStoreEditor", () => {
  it("starts a new section with one pass, the usual roles and euros", () => {
    const onContentChange = vi.fn();
    render(<TicketStoreEditor sectionId="s1" content={{}} onContentChange={onContentChange} />);
    expect(onContentChange).toHaveBeenCalledWith({
      ticket_passes: [expect.objectContaining({ id: expect.stringMatching(/^pass-[a-z0-9]{1,6}$/), name: "Full pass", price: 15000, pass_kind: "Full" })],
      ticket_roles: ["Leader", "Follower"],
      ticket_currency: "eur",
      ticket_max_tickets: 10,
    });
  });

  it("keeps an existing section as it is, stores prices in cents and keeps each pass id", () => {
    const onContentChange = vi.fn();
    const content = { ticket_passes: [{ id: "pass-abc123", name: "Full pass", price: 15000 }], ticket_roles: ["Leader"] };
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
});
