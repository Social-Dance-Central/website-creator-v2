import { describe, it, expect } from "vitest";
import { countryFlag, displayName, shapeVisitStats, utcDayBefore } from "../visit-stats";

const NOW = new Date(Date.UTC(2026, 10, 18, 15));

describe("shapeVisitStats", () => {
  it("fills the range with zero days and adds up the totals", () => {
    const stats = shapeVisitStats({
      days: [
        { day: "2026-11-16", views: 10, visitors: 4 },
        { day: "2026-11-18", views: "5", visitors: "3" },
      ],
      visits: "6",
      top: { country: [{ value: "ES", views: "12", visitors: 5 }] },
    }, 3, NOW);
    expect(stats.days).toEqual([
      { day: "2026-11-16", views: 10, visitors: 4 },
      { day: "2026-11-17", views: 0, visitors: 0 },
      { day: "2026-11-18", views: 5, visitors: 3 },
    ]);
    expect([stats.views, stats.visitors, stats.visits]).toEqual([15, 7, 6]);
    expect(stats.top.country).toEqual([{ value: "ES", views: 12, visitors: 5 }]);
  });

  it("tolerates an empty or malformed answer", () => {
    const stats = shapeVisitStats(null, 7, NOW);
    expect(stats.days).toHaveLength(7);
    expect([stats.views, stats.visitors, stats.visits]).toEqual([0, 0, 0]);
    expect(stats.top).toEqual({});
  });
});

describe("helpers", () => {
  it("counts days back in UTC", () => {
    expect(utcDayBefore(NOW, 0)).toBe("2026-11-18");
    expect(utcDayBefore(NOW, 18)).toBe("2026-10-31");
  });

  it("draws a flag only for country codes", () => {
    expect(countryFlag("ES")).toBe("🇪🇸");
    expect(countryFlag("")).toBe("");
    expect(countryFlag("es")).toBe("");
  });

  it("names countries and languages in the editor's language", () => {
    expect(displayName("region", "ES", "en")).toBe("Spain");
    expect(displayName("language", "es", "en")).toBe("Spanish");
    expect(displayName("region", "ES", "es")).toBe("España");
  });
});
