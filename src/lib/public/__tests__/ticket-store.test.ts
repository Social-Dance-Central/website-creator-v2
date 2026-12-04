import { describe, expect, it } from "vitest";
import { STRIPE_JS_URL, TICKET_DANCE_ROLES as SERVER_ROLES, TICKET_MAX_PER_ORDER } from "@shared/ticket-store";
import {
  TICKET_DANCE_ROLES,
  TICKET_ORDER_MAX,
  TICKET_STRIPE_JS_URL,
  checkoutBody,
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
