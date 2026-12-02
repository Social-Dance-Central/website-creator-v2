// @vitest-environment node
import { describe, expect, it } from "vitest";
import { renderTicketEmailPreview } from "../ticket-email-preview.js";
import type { TicketStoreServerConfig } from "../../../shared/ticket-store.js";

const store: TicketStoreServerConfig = {
  storeId: "sec-tickets",
  title: "Bachata Fest",
  currency: "eur",
  passes: [
    { id: "full", name: "Full pass", price: 15000, passKind: "Full" },
    { id: "party", name: "Party pass", price: 4000 },
  ],
  mode: "direct",
  bookingFee: { percent: 1.53, fixed: 77 },
  email: { subject: "Your tickets for {{event}}", accent: "#F97316" },
};

describe("renderTicketEmailPreview", () => {
  it("renders the site's real ticket email on made-up tickets, one per pass, images inlined", () => {
    const { subject, html } = renderTicketEmailPreview(store);
    expect(subject).toBe("Your tickets for Bachata Fest");
    expect(html).toContain("Full pass");
    expect(html).toContain("Party pass");
    expect(html).toContain("Alex Dancer");
    expect(html).not.toContain("cid:");
    expect(html).toContain("data:image/png;base64,");
  });

  it("shows the order total with the booking fee, like the real email", () => {
    // 150 + (2.30 + 0.77) + 40 + (0.61 + 0.77) = 194.45
    expect(renderTicketEmailPreview(store).html).toContain("194.45");
  });

  it("makes two tickets of a single pass", () => {
    const html = renderTicketEmailPreview({ ...store, passes: [store.passes[0]!], bookingFee: undefined }).html;
    expect(html).toContain("Sam Dancer");
    expect(html.split("Full pass").length).toBeGreaterThan(2);
  });
});
