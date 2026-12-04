import { describe, expect, it } from "vitest";
import { STRIPE_JS_URL, TICKET_DANCE_ROLES as SERVER_ROLES, TICKET_MAX_PER_ORDER } from "@shared/ticket-store";
import {
  TICKET_DANCE_ROLES,
  TICKET_ORDER_MAX,
  TICKET_STRIPE_JS_URL,
  checkoutBody,
  consentHref,
  formatTicketNumber,
  formatTicketPrice,
  holdersFor,
  orderProblem,
  orderAmounts,
  promoDiscount,
  ticketBookingFee,
  toBookingFee,
  returnedSessionId,
  toTicketCurrency,
  toTicketMax,
  toTicketPasses,
  checkoutFormAppearance,
  cssColorToHex,
  webFontFamily,
} from "../ticket-store";

const passes = toTicketPasses([
  { id: "full", name: " Full pass ", price: 15000, capacity: 100 },
  { id: "party", name: "Party", price: 4000, sold_out: true },
  { id: "full", name: "Duplicate", price: 1 },
  { id: "bad id", name: "X", price: 1 },
  { id: "half", name: "Half", price: 1.5 },
]);

describe("ticket store model", () => {
  it("mirrors the server's Stripe.js and order limit", () => {
    expect(TICKET_STRIPE_JS_URL).toBe(STRIPE_JS_URL);
    expect(TICKET_ORDER_MAX).toBe(TICKET_MAX_PER_ORDER);
    expect(TICKET_DANCE_ROLES).toEqual(SERVER_ROLES);
  });

  it("keeps only well-formed passes, limits and currencies", () => {
    expect(passes).toEqual([
      { id: "full", name: "Full pass", description: "", price: 15000, soldOut: false, capacity: 100 },
      { id: "party", name: "Party", description: "", price: 4000, soldOut: true, capacity: null },
    ]);
    expect(toTicketMax(50)).toBe(20);
    expect(toTicketMax(undefined)).toBe(10);
    expect(toTicketCurrency("GBP")).toBe("gbp");
    expect(toTicketCurrency("euro")).toBe("eur");
  });

  it("formats prices and ticket numbers", () => {
    expect(formatTicketPrice(15000, "eur", "en")).toBe("€150.00");
    expect(formatTicketPrice(5000, "jpy", "en")).toBe("¥5,000");
    expect(formatTicketNumber("K7QX3M9AB2")).toBe("K7QX3-M9AB2");
  });

  it("keeps typed holders when quantities change", () => {
    const first = holdersFor({ full: 2 }, passes, []);
    const typed = first.map((h, i) => ({ ...h, name: `Name ${String(i)}` }));
    expect(holdersFor({ full: 1, party: 1 }, passes, typed)).toEqual([
      { pass: "full", name: "Name 0", role: "", email: "" },
      { pass: "party", name: "", role: "", email: "" },
    ]);
  });

  it("checks the order like the server does", () => {
    const holders = [{ pass: "full", name: "Bea", role: "Follower", email: "" }];
    const opts = { askHolderEmail: true, max: 4 };
    expect(orderProblem({ name: "Bea", email: "bea@fest.test" }, holders, opts)).toBeNull();
    expect(orderProblem({ name: "Bea", email: "bea@fest.test" }, [], opts)).toBe("no_tickets");
    expect(orderProblem({ name: "Bea", email: "bea@fest.test" }, [{ ...holders[0]!, role: "" }], opts)).toBe("role");
    expect(orderProblem({ name: "Bea", email: "bea@fest.test" }, [{ ...holders[0]!, role: "Both" }], opts)).toBe("role");
    expect(orderProblem({ name: "Bea", email: "bea@fest.test" }, [{ ...holders[0]!, role: "RoleRotation" }], opts)).toBeNull();
    expect(orderProblem({ name: "Bea", email: "bea@fest.test" }, [{ ...holders[0]!, email: "nope" }], opts)).toBe("holder_email");
    expect(orderProblem({ name: "", email: "bea@fest.test" }, holders, opts)).toBe("buyer_name");
    expect(orderProblem({ name: "Bea", email: "bea" }, holders, opts)).toBe("buyer_email");
    expect(orderAmounts([...holders, { pass: "party", name: "F", role: "", email: "" }], passes, null).total).toBe(19000);
    expect(checkoutBody({ name: " Bea ", email: " bea@fest.test " }, holders, "/t")).toEqual({
      buyer: { name: "Bea", email: "bea@fest.test" },
      tickets: [{ pass: "full", name: "Bea", role: "Follower", email: "" }],
      returnPath: "/t",
    });
    expect(checkoutBody({ name: "Bea", email: "bea@fest.test" }, holders, "/t", "es", "SUMMER")).toMatchObject({ language: "es", promo: "SUMMER" });
  });

  it("reads only a Stripe session id from the return URL", () => {
    expect(returnedSessionId("?ticket_session=cs_test_abc")).toBe("cs_test_abc");
    expect(returnedSessionId("?ticket_session=javascript:alert(1)")).toBeNull();
    expect(returnedSessionId("")).toBeNull();
  });

  it("computes the booking fee like server.js", () => {
    expect(toBookingFee(false, 1.5, 75)).toBeNull();
    expect(toBookingFee(true, 0, 0)).toBeNull();
    const fee = toBookingFee(true, 1.5, 75);
    expect(fee).toEqual({ percent: 1.5, fixed: 75 });
    expect(ticketBookingFee(15000, fee)).toBe(300);
    expect(ticketBookingFee(0, fee)).toBe(0);
    const holders = [{ pass: "full", name: "A", role: "Leader", email: "" }, { pass: "party", name: "B", role: "Leader", email: "" }];
    expect(orderAmounts(holders, passes, fee)).toEqual({ tickets: 19000, discount: 0, fees: 435, total: 19435 });
    // A promo code for the full pass: 20 off it, the fee on what is paid (like server.js).
    const promo = { code: "SUMMER", amount: 2000, passes: ["full"] };
    expect(promoDiscount(promo, "full", 15000)).toBe(2000);
    expect(promoDiscount(promo, "party", 4000)).toBe(0);
    expect(promoDiscount({ ...promo, passes: null, amount: 99999 }, "full", 15000)).toBe(14950);
    expect(orderAmounts(holders, passes, fee, promo)).toEqual({ tickets: 17000, discount: 2000, fees: ticketBookingFee(13000, fee) + ticketBookingFee(4000, fee), total: 17000 + ticketBookingFee(13000, fee) + ticketBookingFee(4000, fee) });
  });
});

describe("checkout form appearance", () => {
  it("turns resolved CSS colours into #rrggbb, and refuses see-through or unreadable ones", () => {
    expect(cssColorToHex("rgb(255, 0, 102)")).toBe("#ff0066");
    expect(cssColorToHex("rgb(16 16 16)")).toBe("#101010");
    expect(cssColorToHex("rgba(0, 0, 0, 1)")).toBe("#000000");
    expect(cssColorToHex("rgba(0, 0, 0, 0.5)")).toBeNull();
    expect(cssColorToHex("rgb(0 0 0 / 50%)")).toBeNull();
    expect(cssColorToHex("rgb(0 0 0 / 100%)")).toBe("#000000");
    // Malformed alpha is unreadable, never "opaque".
    for (const bad of ["rgba(0, 0, 0, .)", "rgb(0 0 0 / %)", "rgba(0, 0, 0, abc)", "rgb(0 0 0 / 1e3)", "rgb(1, 2)", "hsl(0 0% 0%)"]) {
      expect(cssColorToHex(bad)).toBeNull();
    }
  });

  it("reads the modern colours browsers report (oklch, oklab, color(srgb))", () => {
    expect(cssColorToHex("color(srgb 1 0 0.4)")).toBe("#ff0066");
    expect(cssColorToHex("color(display-p3 1 0 0)")).toBeNull();
    // Pure white / black and a known sRGB red, in OKLab and OKLCH.
    expect(cssColorToHex("oklab(1 0 0)")).toBe("#ffffff");
    expect(cssColorToHex("oklch(0 0 0)")).toBe("#000000");
    expect(cssColorToHex("oklch(0.628 0.2577 29.23)")).toBe("#ff0000");
    expect(cssColorToHex("oklab(62.8% 0.2249 0.1258)")).toBe("#ff0000");
    expect(cssColorToHex("oklch(0.2 0.05 20 / 0.5)")).toBeNull();
    // A dark OKLCH background still picks Stripe's night theme.
    const dark = checkoutFormAppearance({ background: "oklch(0.18 0.05 20)", text: "", primary: "", danger: "" }, "");
    // No text colour: the visible background alone picks the theme.
    expect(dark.appearance.theme).toBe("night");
    expect(dark.appearance.variables?.colorBackground).toMatch(/^#[0-9a-f]{6}$/);
  });

  it("only names a web font (never a generic family)", () => {
    expect(webFontFamily('"Open Sans", sans-serif')).toBe("Open Sans");
    expect(webFontFamily("system-ui, sans-serif")).toBeNull();
    expect(webFontFamily("")).toBeNull();
  });

  it("styles the form like the site: night theme on dark, its colours and its Google font", () => {
    const dark = checkoutFormAppearance({ background: "rgb(20, 5, 8)", text: "rgb(250, 250, 250)", primary: "rgb(255, 0, 102)", danger: "rgb(220, 38, 38)" }, "Montserrat, sans-serif");
    expect(dark.appearance).toEqual({
      theme: "night",
      labels: "above",
      variables: {
        // The section's field tints (text 7% then 10%) over the visible #140508.
        borderRadius: "8px", fontSizeBase: "16px", colorBackground: "#392d30", colorText: "#fafafa", colorPrimary: "#ff0066", colorDanger: "#dc2626",
        fontFamily: '"Montserrat", system-ui, sans-serif',
      },
    });
    expect(dark.fonts).toEqual([{ cssSrc: "https://fonts.googleapis.com/css2?family=Montserrat:wght@400;500;600&display=swap" }]);
    const light = checkoutFormAppearance({ background: "rgb(255, 255, 255)", text: "", primary: "", danger: "" }, "system-ui");
    expect(light.appearance.theme).toBe("stripe");
    expect(light.fonts).toEqual([]);
  });

  it("never paints the fields in a theme colour nobody sees: a photo behind = neutral, tinted like the section's fields", () => {
    // Light text over an image (unknown colour): near-black, not the theme's green or red.
    expect(checkoutFormAppearance({ background: null, text: "rgb(250, 250, 250)", primary: "", danger: "" }, "").appearance)
      .toMatchObject({ theme: "night", variables: { colorBackground: "#393939" } });
    // Dark text over an image: near-white.
    expect(checkoutFormAppearance({ background: null, text: "rgb(42, 47, 60)", primary: "", danger: "" }, "").appearance)
      .toMatchObject({ theme: "stripe", variables: { colorBackground: "#dcdddf" } });
    // A solid section colour that is visible: its own hue, tinted.
    expect(checkoutFormAppearance({ background: "rgb(16, 40, 20)", text: "rgb(250, 250, 250)", primary: "", danger: "" }, "").appearance.variables)
      .toMatchObject({ colorBackground: "#364b39" });
  });
});

describe("payment form field colour chosen in the section", () => {
  const colors = { background: null, text: "rgb(250, 250, 250)", primary: "", danger: "" };

  it("takes the chosen colour exactly, with Stripe's theme and the text following it", () => {
    expect(checkoutFormAppearance(colors, "", "#3a0d14").appearance)
      .toMatchObject({ theme: "night", variables: { colorBackground: "#3a0d14", colorText: "#fafafa" } });
    // A light field under the page's light text: dark text, light theme (still readable).
    expect(checkoutFormAppearance(colors, "", "#f5f0e6").appearance)
      .toMatchObject({ theme: "stripe", variables: { colorBackground: "#f5f0e6", colorText: "#1a1a1a" } });
  });

  it("stays automatic without a valid colour", () => {
    const auto = checkoutFormAppearance(colors, "").appearance.variables;
    expect(checkoutFormAppearance(colors, "", "red; x").appearance.variables).toEqual(auto);
    expect(checkoutFormAppearance(colors, "", null).appearance.variables).toEqual(auto);
  });
});

describe("consent boxes", () => {
  const buyer = { name: "Bea", email: "bea@fest.test" };
  const holders = [{ pass: "full", name: "Bea", role: "Follower" as const, email: "" }];
  const asked = { terms: true, nonRefundable: true };

  it("keeps the order from payment until every asked box is ticked, after the other fields", () => {
    const base = { askHolderEmail: false, max: 4, asked };
    expect(orderProblem({ name: "", email: "" }, holders, { ...base, accepted: { terms: false, nonRefundable: false } })).toBe("buyer_name");
    expect(orderProblem(buyer, holders, { ...base, accepted: { terms: false, nonRefundable: false } })).toBe("terms");
    expect(orderProblem(buyer, holders, { ...base, accepted: { terms: true, nonRefundable: false } })).toBe("non_refundable");
    expect(orderProblem(buyer, holders, { ...base, accepted: { terms: true, nonRefundable: true } })).toBeNull();
    // Nothing asked: nothing to tick.
    expect(orderProblem(buyer, holders, { askHolderEmail: false, max: 4 })).toBeNull();
  });

  it("sends what was ticked, and nothing when nothing was", () => {
    expect(checkoutBody(buyer, holders, "/t", "en", undefined, { terms: true, nonRefundable: true }).accept).toEqual({ terms: true, nonRefundable: true });
    expect(checkoutBody(buyer, holders, "/t", "en", undefined, { terms: false, nonRefundable: false })).not.toHaveProperty("accept");
    expect(checkoutBody(buyer, holders, "/t")).not.toHaveProperty("accept");
  });

  it("links only to an https page or a page of the site", () => {
    expect(consentHref("https://fest.test/terms")).toBe("https://fest.test/terms");
    expect(consentHref("/legal/refunds")).toBe("/legal/refunds");
    for (const bad of ["javascript:alert(1)", "//evil.test", "http://fest.test", "data:text/html,x", "/a b", 42, undefined]) {
      expect(consentHref(bad)).toBeNull();
    }
  });
});
