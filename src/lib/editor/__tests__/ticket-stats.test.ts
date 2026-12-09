import { describe, expect, it } from "vitest";
import { countryRows, passRows, percent, type TicketStats } from "../ticket-stats";

const stats: TicketStats = {
  sold: 5, cash: 0, cashAmount: 0, free: 1, refunded: 1,
  passes: [
    { passId: "pass-party", passName: "Party pass", sold: 1, cash: 0, free: 0, refunded: 1, roles: { Leader: 1 } },
    { passId: "pass-old", passName: "Early bird", sold: 4, cash: 0, free: 1, refunded: 0, roles: { Follower: 5 } },
  ],
  roles: [],
  countries: [],
};

describe("ticket sales rows", () => {
  it("lists the section's passes in order with their seats, then removed passes that still have tickets", () => {
    const rows = passRows(stats, [
      { id: "pass-full", name: "Full pass", capacity: 100 },
      { id: "pass-party", name: "Party (renamed)", capacity: null },
    ]);
    expect(rows.map((r) => [r.passId, r.passName, r.sold, r.free, r.capacity])).toEqual([
      ["pass-full", "Full pass", 0, 0, 100],
      ["pass-party", "Party (renamed)", 1, 0, null],
      ["pass-old", "Early bird", 4, 1, null],
    ]);
  });

  it("folds the countries past the limit into one row, unknown last", () => {
    const countries = [
      { country: "ES", tickets: 5 }, { country: "FR", tickets: 3 }, { country: "DE", tickets: 2 }, { country: "PT", tickets: 1 },
      { country: null, tickets: 4 },
    ];
    expect(countryRows(countries, 2)).toEqual([
      { country: "ES", tickets: 5 }, { country: "FR", tickets: 3 }, { country: null, other: 2, tickets: 3 }, { country: null, tickets: 4 },
    ]);
    expect(countryRows(countries)).toHaveLength(5);
  });

  it("rounds shares and never divides by zero", () => {
    expect(percent(1, 3)).toBe(33);
    expect(percent(0, 0)).toBe(0);
  });
});
