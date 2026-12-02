// @vitest-environment node
import { describe, expect, it } from "vitest";
import { collectTicketStores, eventDatesLine, hexColor } from "../ticket-stores.js";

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

describe("ticket email look", () => {
  it("reads the site colour as hex from hex or the editor's HSL triplet", () => {
    expect(hexColor("#FF0066")).toBe("#ff0066");
    expect(hexColor("#f06")).toBe("#ff0066");
    expect(hexColor("222 90% 53%")).toBe("#1b5cf3");
    expect(hexColor("hsl(0 100% 50%)")).toBe("#ff0000");
    expect(hexColor("red; x")).toBeUndefined();
    expect(hexColor(undefined)).toBeUndefined();
  });

  it("prints the event dates", () => {
    expect(eventDatesLine("2026-11-27", "2026-11-29")).toBe("27 – 29 Nov 2026");
    expect(eventDatesLine("2026-11-30", "2026-12-02")).toBe("30 Nov – 2 Dec 2026");
    expect(eventDatesLine("2026-12-31", "2027-01-02")).toBe("31 Dec 2026 – 2 Jan 2027");
    expect(eventDatesLine("2026-11-27", "")).toBe("27 Nov 2026");
    expect(eventDatesLine("", "2026-11-29")).toBe("");
  });

  it("bakes the site's logo background, share image, dates, place, address and font", () => {
    const stores = collectTicketStores({
      title: "Fest", color_primary: "222 90% 53%", color_background: "140 100% 95%", logo: "https://media.example/logo.png",
      seo_image: "https://media.example/share.jpg", start_date: "2026-11-27", end_date: "2026-11-29", location_text: "CanDance, Amsterdam",
      font_heading: "Outfit", sections: [section("11111111-1111-4111-8111-111111111111", content)],
    }, "https://fest.test");
    expect(stores["11111111-1111-4111-8111-111111111111"]?.email).toMatchObject({
      accent: "#1b5cf3", logoBackground: "#e5ffee", imageUrl: "https://media.example/share.jpg",
      when: "27 – 29 Nov 2026", where: "CanDance, Amsterdam", siteUrl: "https://fest.test", font: "Outfit",
    });
  });
});
