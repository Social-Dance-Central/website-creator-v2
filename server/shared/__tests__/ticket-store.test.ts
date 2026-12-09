import { describe, expect, it } from "vitest";
import {
  buildTicketStoreServerConfig,
  isStripeAccountId,
  parseTicketDbUrl,
  recommendedBookingFee,
  ticketDatabaseName,
  isStripePublishableKey,
  looksLikeStripeSecret,
  parsePriceToCents,
  stripeCheckoutFont,
  consentLink,
} from "../ticket-store.js";

const base = {
  storeId: "sec-1",
  currency: "EUR",
  passes: [
    { id: "full", name: " Full   pass ", price: 15000, passKind: "Full", capacity: 200, onlineCapacity: 150 },
    { id: "party", name: "Party", price: 4000, capacity: -1, onlineCapacity: 1.5 },
  ],
};

describe("ticket store config", () => {
  it("bakes a clean config for a direct store", () => {
    const out = buildTicketStoreServerConfig({ ...base, title: "Fest", roles: ["Leader", "Follower", "Leader", ""], maxTickets: 99, askHolderEmail: true, returnPath: "/tickets" });
    expect(out).toEqual({
      ok: true,
      config: {
        storeId: "sec-1", currency: "eur", mode: "direct", title: "Fest", roles: ["Leader", "Follower", "RoleRotation"], askHolderEmail: true, maxTickets: 20, returnPath: "/tickets",
        passes: [
          { id: "full", name: "Full pass", price: 15000, passKind: "Full", capacity: 200, onlineCapacity: 150 },
          { id: "party", name: "Party", price: 4000 },
        ],
      },
    });
  });

  it("keeps the fallback page's look: a #rrggbb button and a font Stripe has", () => {
    const look = (checkout: unknown) => {
      const out = buildTicketStoreServerConfig({ ...base, checkout });
      return out.ok ? out.config.checkout : null;
    };
    expect(look({ button: "#FF0066", font: "Open Sans" })).toEqual({ button: "#ff0066", font: "open_sans" });
    expect(look({ button: "red", font: "Comic Sans" })).toBeUndefined();
    expect(look(undefined)).toBeUndefined();
    expect(stripeCheckoutFont("'Montserrat', sans-serif")).toBe("montserrat");
    expect(stripeCheckoutFont("Roboto Slab")).toBe("roboto_slab");
    expect(stripeCheckoutFont("Bebas Neue")).toBeNull();
  });

  it("keeps the consent boxes the store asks for, with a safe link only", () => {
    const consents = (value: unknown) => {
      const out = buildTicketStoreServerConfig({ ...base, consents: value });
      return out.ok ? out.config.consents : null;
    };
    expect(consents({ terms: { url: "https://fest.test/terms" }, nonRefundable: { url: "/legal/refunds" } }))
      .toEqual({ terms: { url: "https://fest.test/terms" }, nonRefundable: { url: "/legal/refunds" } });
    expect(consents({ terms: { url: "javascript:alert(1)" } })).toEqual({ terms: {} });
    expect(consents({ terms: undefined, nonRefundable: undefined })).toBeUndefined();
    expect(consents(undefined)).toBeUndefined();
    for (const bad of ["javascript:alert(1)", "//evil.test/x", "http://fest.test", "/a b", '/x"onclick', "data:text/html,x", ""]) {
      expect(consentLink(bad)).toBeUndefined();
    }
    expect(consentLink(" /legal/terms ")).toBe("/legal/terms");
  });

  it("needs a connected account and a sane fee with Connect", () => {
    expect(buildTicketStoreServerConfig({ ...base, mode: "connect" })).toEqual({ ok: false, problems: ["bad_account"] });
    expect(buildTicketStoreServerConfig({ ...base, mode: "connect", account: "acct_1X", feePercent: 120 })).toEqual({ ok: false, problems: ["bad_fee"] });
    const ok = buildTicketStoreServerConfig({ ...base, mode: "connect", account: "acct_1X", feePercent: 2.5, feeFixed: 30 });
    expect(ok.ok && ok.config).toMatchObject({ mode: "connect", account: "acct_1X", feePercent: 2.5, feeFixed: 30 });
  });

  it("refuses stores that cannot sell", () => {
    expect(buildTicketStoreServerConfig({ storeId: "s", currency: "eu", passes: [] })).toEqual({ ok: false, problems: ["bad_currency", "no_passes"] });
    expect(buildTicketStoreServerConfig({ ...base, passes: [base.passes[0], base.passes[0]] })).toEqual({ ok: false, problems: ["duplicate_pass"] });
    expect(buildTicketStoreServerConfig({ ...base, passes: [{ id: "x", name: "X", price: 1.5 }] })).toEqual({ ok: false, problems: ["bad_pass", "no_passes"] });
  });

  it("recommends Stripe's card fee + €0.50 per ticket and bakes a sane booking fee", () => {
    expect(recommendedBookingFee("eur")).toEqual({ percent: 1.53, fixed: 77 });
    expect(recommendedBookingFee("GBP")).toEqual({ percent: 1.53, fixed: 72 });
    expect(recommendedBookingFee("usd")).toEqual({ percent: 2.99, fixed: 83 });
    expect(recommendedBookingFee("sek")).toEqual({ percent: 2.99, fixed: 83 });
  });

  it("grosses the recommendation up so the organizer nets the full price after Stripe and the platform", () => {
    for (const price of [1000, 4500, 15000]) {
      const fee = recommendedBookingFee("eur");
      const buyerFee = Math.round(price * fee.percent / 100) + fee.fixed;
      const stripe = (price + buyerFee) * 0.015 + 25;
      expect(price + buyerFee - stripe - 50).toBeGreaterThanOrEqual(price);
    }
    const ok = buildTicketStoreServerConfig({ ...base, bookingFee: { percent: 1.5, fixed: 75 } });
    expect(ok.ok && ok.config.bookingFee).toEqual({ percent: 1.5, fixed: 75 });
    const none = buildTicketStoreServerConfig({ ...base, bookingFee: { percent: 0, fixed: 0 } });
    expect(none.ok && none.config.bookingFee).toBeUndefined();
    expect(buildTicketStoreServerConfig({ ...base, bookingFee: { percent: 80, fixed: 1.5 } })).toEqual({ ok: false, problems: ["bad_booking_fee"] });
  });

  it("keeps only safe email settings", () => {
    const out = buildTicketStoreServerConfig({ ...base, email: { subject: "Hi {{name}}", body: "Body", replyTo: "Hello@Fest.test", accent: "red", logoUrl: "http://x" } });
    expect(out.ok && out.config.email).toEqual({ subject: "Hi {{name}}", body: "Body", replyTo: "hello@fest.test" });
  });

  it("names one database per site and accepts only Turso database URLs", () => {
    expect(ticketDatabaseName("3F2504E0-4F89-11D3-9A0C-0305E82C3301")).toBe("sdc-tickets-3f2504e04f8911d39a0c0305e82c3301");
    expect(parseTicketDbUrl("libsql://sdc-tickets-abc-rodriwp.aws-eu-west-1.turso.io")).toBe("libsql://sdc-tickets-abc-rodriwp.aws-eu-west-1.turso.io");
    expect(parseTicketDbUrl("https://DB-org.turso.io/")).toBe("libsql://db-org.turso.io");
    expect(parseTicketDbUrl("libsql://evil.example.com")).toBeNull();
    expect(parseTicketDbUrl("libsql://db.turso.io.evil.com")).toBeNull();
    expect(parseTicketDbUrl("libsql://u:p@db.turso.io")).toBeNull();
    expect(parseTicketDbUrl("libsql://db.turso.io/path")).toBeNull();
    expect(parseTicketDbUrl(undefined)).toBeNull();
  });

  it("reads prices and recognises Stripe keys", () => {
    expect(parsePriceToCents("150")).toBe(15000);
    expect(parsePriceToCents("149,9")).toBe(14990);
    expect(parsePriceToCents("0.05")).toBe(5);
    expect(parsePriceToCents("1.234")).toBeNull();
    expect(parsePriceToCents("-1")).toBeNull();
    expect(parsePriceToCents("1.2.3")).toBeNull();
    expect(isStripePublishableKey("pk_test_51Habc123XYZ")).toBe(true);
    expect(isStripePublishableKey("sk_test_51Habc123XYZ")).toBe(false);
    expect(isStripeAccountId("acct_1Abc")).toBe(true);
    expect(looksLikeStripeSecret("sk_live_abc")).toBe(true);
    expect(looksLikeStripeSecret("pk_live_abc")).toBe(false);
  });
});
