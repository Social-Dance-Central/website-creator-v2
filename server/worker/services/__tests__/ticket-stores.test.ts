// @vitest-environment node
import { describe, expect, it } from "vitest";
import { collectTicketStores } from "../ticket-stores.js";

const section = (id: string, content: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({ id, type: "ticket_store", content, ...extra });
const content = {
  ticket_event_name: "Tickets",
  ticket_currency: "eur",
  ticket_passes: [
    { id: "full", name: "Full pass", price: 15000, pass_kind: "Full", capacity: 200 },
    { id: "party", name: "Party", price: 4000, sold_out: true, capacity: null },
  ],
  ticket_roles: ["Leader", "Follower"],
  ticket_ask_holder_email: true,
  ticket_max_tickets: 6,
  ticket_pass_fees: true,
  ticket_booking_fee_percent: 1.5,
  ticket_booking_fee_fixed: 75,
  ticket_email_subject: "Your tickets",
  ticket_email_body: "Hi {{name}}",
  ticket_email_from_name: "Fest",
  ticket_email_reply_to: "info@fest.test",
};

describe("collectTicketStores", () => {
  it("bakes every visible ticket store section with the site's payment settings", () => {
    const stores = collectTicketStores({
      title: "Bachata Fest",
      color_primary: "#ff0066",
      logo: "https://media.example/logo.png",
      ticket_stripe_mode: "connect",
      ticket_stripe_account: "acct_1Fest",
      ticket_fee_percent: 2,
      sections: [
        section("11111111-1111-4111-8111-111111111111", content),
        section("22222222-2222-4222-8222-222222222222", content, { show: false }),
        { id: "x", type: "form", content: {} },
      ],
    });
    expect(Object.keys(stores)).toEqual(["11111111-1111-4111-8111-111111111111"]);
    expect(stores["11111111-1111-4111-8111-111111111111"]).toEqual({
      storeId: "11111111-1111-4111-8111-111111111111",
      title: "Tickets",
      siteName: "Bachata Fest",
      currency: "eur",
      mode: "connect",
      account: "acct_1Fest",
      feePercent: 2,
      roles: ["Leader", "Follower", "Role rotation"],
      askHolderEmail: true,
      maxTickets: 6,
      bookingFee: { percent: 1.5, fixed: 75 },
      passes: [
        { id: "full", name: "Full pass", price: 15000, passKind: "Full", capacity: 200 },
        { id: "party", name: "Party", price: 4000, soldOut: true },
      ],
      email: { subject: "Your tickets", body: "Hi {{name}}", fromName: "Fest", replyTo: "info@fest.test", accent: "#ff0066", logoUrl: "https://media.example/logo.png" },
    });
  });

  it("leaves out a store that cannot sell", () => {
    expect(collectTicketStores({ sections: [section("a", { ticket_passes: [] })] })).toEqual({});
    expect(collectTicketStores({ ticket_stripe_mode: "connect", sections: [section("b", content)] })).toEqual({});
  });
});
