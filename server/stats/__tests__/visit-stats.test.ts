// @vitest-environment node
import { describe, it, expect, vi } from "vitest";
import {
  VisitStatsCollector,
  browserOf,
  clickTarget,
  countryOf,
  deviceOf,
  isBotUserAgent,
  languageOf,
  normalizePath,
  osOf,
  referrerHost,
  type VisitHit,
  type VisitStatRow,
} from "../visit-stats.js";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const INSTAGRAM = IPHONE.replace("Safari/604.1", "Instagram 350.0.0.0");
const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";
const WINDOWS_EDGE = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36 Edg/130.0";
const PAGE = "123e4567-e89b-12d3-a456-426614174000";

function hit(overrides: Partial<VisitHit> = {}): VisitHit {
  return { pageId: PAGE, path: "/", landing: true, userAgent: IPHONE, ip: "203.0.113.5", country: "ES", language: "es-ES", ...overrides };
}

function rowsOf(record: ReturnType<typeof vi.fn>): VisitStatRow[] {
  return record.mock.calls.flatMap((call) => call[0] as VisitStatRow[]);
}

function row(rows: VisitStatRow[], dimension: string, value: string) {
  return rows.find((r) => r.dimension === dimension && r.value === value);
}

describe("user-agent classification", () => {
  it("drops bots, previews and scripts", () => {
    expect(isBotUserAgent("Googlebot/2.1 (+http://www.google.com/bot.html)")).toBe(true);
    expect(isBotUserAgent("facebookexternalhit/1.1")).toBe(true);
    expect(isBotUserAgent("WhatsApp/2.23")).toBe(true);
    expect(isBotUserAgent("Mozilla/5.0 HeadlessChrome/130.0")).toBe(true);
    expect(isBotUserAgent("curl/8.0")).toBe(true);
    expect(isBotUserAgent("")).toBe(true);
    expect(isBotUserAgent(IPHONE)).toBe(false);
    expect(isBotUserAgent(WINDOWS_EDGE)).toBe(false);
  });

  it("names device, browser and system", () => {
    expect([deviceOf(IPHONE), browserOf(IPHONE), osOf(IPHONE)]).toEqual(["mobile", "Safari", "iOS"]);
    expect([deviceOf(ANDROID), browserOf(ANDROID), osOf(ANDROID)]).toEqual(["mobile", "Chrome", "Android"]);
    expect([deviceOf(WINDOWS_EDGE), browserOf(WINDOWS_EDGE), osOf(WINDOWS_EDGE)]).toEqual(["desktop", "Edge", "Windows"]);
    expect(browserOf(INSTAGRAM)).toBe("Instagram");
    // An iPad asks for the desktop site and says "Macintosh"; its touch screen gives it away.
    expect([deviceOf(MAC), osOf(MAC)]).toEqual(["desktop", "macOS"]);
    expect([deviceOf(MAC, true), osOf(MAC, true)]).toEqual(["tablet", "iOS"]);
  });
});

describe("value normalisation", () => {
  it("normalises paths", () => {
    expect(normalizePath("/workshops/?a=1#x")).toBe("/workshops");
    expect(normalizePath("//a//b/")).toBe("/a/b");
    expect(normalizePath("")).toBe("/");
    expect(normalizePath("/" + "x".repeat(300))).toHaveLength(200);
  });

  it("keeps only the referrer's host", () => {
    expect(referrerHost("https://www.instagram.com/p/abc?igsh=1")).toBe("instagram.com");
    expect(referrerHost("android-app://com.google.android.gm")).toBe("");
    expect(referrerHost("not a url")).toBe("");
    expect(referrerHost(undefined)).toBe("");
    expect(referrerHost("https://www.site.com/x", "site.com")).toBe("");
  });

  it("reads language and country codes", () => {
    expect(languageOf("es-ES")).toBe("es");
    expect(languageOf("<script>")).toBe("");
    expect(countryOf("es")).toBe("ES");
    expect(countryOf("XX")).toBe("");
    expect(countryOf("T1")).toBe("");
    expect(countryOf(undefined)).toBe("");
  });
});

describe("link clicks", () => {
  it("keeps an outbound link's host and path only", () => {
    expect(clickTarget("https://www.instagram.com/bachatabeyond/?igsh=abc#x")).toBe("instagram.com/bachatabeyond");
    expect(clickTarget("http://bachatabeyond.com")).toBe("bachatabeyond.com");
    expect(clickTarget("mailto:hi@fest.test")).toBe("");
    expect(clickTarget("not a url")).toBe("");
  });

  it("counts taps and tappers as a click row, without moving page views", async () => {
    const record = vi.fn().mockResolvedValue(undefined);
    const stats = new VisitStatsCollector(record, () => Date.UTC(2026, 10, 28, 18));
    const tap = { pageId: PAGE, target: "https://www.instagram.com/bachatabeyond/", userAgent: IPHONE, ip: "203.0.113.5" };
    expect(stats.addClick(tap)).toBe(true);
    expect(stats.addClick(tap)).toBe(true);
    expect(stats.addClick({ ...tap, ip: "198.51.100.7", userAgent: ANDROID })).toBe(true);
    expect(stats.addClick({ ...tap, userAgent: "Googlebot/2.1" })).toBe(false);
    expect(stats.addClick({ ...tap, target: "javascript:alert(1)" })).toBe(false);
    await stats.flush();
    const rows = rowsOf(record);
    expect(row(rows, "click", "instagram.com/bachatabeyond")).toMatchObject({ day: "2026-11-28", views: 3, visitors: 2 });
    expect(rows.filter((r) => r.dimension !== "click")).toEqual([]);
  });
});

describe("VisitStatsCollector", () => {
  it("counts views per dimension and each visitor once a day", async () => {
    const record = vi.fn().mockResolvedValue(undefined);
    const stats = new VisitStatsCollector(record, () => Date.UTC(2026, 10, 18, 10));
    stats.add(hit({ referrer: "https://www.instagram.com/", source: "IG-Story" }));
    stats.add(hit({ path: "/workshops", landing: false, referrer: "https://ignored.example/" }));
    stats.add(hit({ ip: "198.51.100.7", userAgent: ANDROID, country: "FR", language: "fr" }));
    await stats.flush();

    const rows = rowsOf(record);
    expect(row(rows, "total", "")).toMatchObject({ day: "2026-11-18", views: 3, visitors: 2 });
    expect(row(rows, "path", "/")).toMatchObject({ views: 2, visitors: 2 });
    expect(row(rows, "path", "/workshops")).toMatchObject({ views: 1, visitors: 1 });
    expect(row(rows, "country", "ES")).toMatchObject({ views: 2, visitors: 1 });
    expect(row(rows, "country", "FR")).toMatchObject({ views: 1, visitors: 1 });
    // Where a visit came from only counts on its first view.
    expect(row(rows, "referrer", "instagram.com")).toMatchObject({ views: 1, visitors: 1 });
    expect(row(rows, "referrer", "ignored.example")).toBeUndefined();
    expect(row(rows, "referrer", "")).toMatchObject({ views: 1 });
    expect(row(rows, "source", "ig-story")).toMatchObject({ views: 1 });
    expect(row(rows, "language", "fr")).toMatchObject({ views: 1 });
    expect(stats.pendingRows).toBe(0);
  });

  it("ignores bots", async () => {
    const record = vi.fn().mockResolvedValue(undefined);
    const stats = new VisitStatsCollector(record);
    expect(stats.add(hit({ userAgent: "Googlebot/2.1" }))).toBe(false);
    await stats.flush();
    expect(record).not.toHaveBeenCalled();
  });

  it("forgets visitors on a new UTC day", async () => {
    let now = Date.UTC(2026, 10, 18, 23, 59);
    const record = vi.fn().mockResolvedValue(undefined);
    const stats = new VisitStatsCollector(record, () => now);
    stats.add(hit());
    now = Date.UTC(2026, 10, 19, 0, 1);
    stats.add(hit());
    await stats.flush();
    const totals = rowsOf(record).filter((r) => r.dimension === "total");
    expect(totals).toEqual([
      expect.objectContaining({ day: "2026-11-18", views: 1, visitors: 1 }),
      expect.objectContaining({ day: "2026-11-19", views: 1, visitors: 1 }),
    ]);
  });

  it("folds values past the per-dimension cap into (other)", async () => {
    const record = vi.fn().mockResolvedValue(undefined);
    const stats = new VisitStatsCollector(record, () => Date.UTC(2026, 10, 18));
    for (let i = 0; i < 105; i++) stats.add(hit({ path: `/p${String(i)}` }));
    await stats.flush();
    const paths = rowsOf(record).filter((r) => r.dimension === "path");
    expect(paths).toHaveLength(101);
    expect(row(paths, "path", "(other)")).toMatchObject({ views: 5 });
  });

  it("keeps a failed batch for the next flush", async () => {
    const record = vi.fn()
      .mockRejectedValueOnce(new Error("db down"))
      .mockResolvedValue(undefined);
    const stats = new VisitStatsCollector(record, () => Date.UTC(2026, 10, 18));
    stats.add(hit());
    await stats.flush();
    stats.add(hit({ ip: "198.51.100.9" }));
    await stats.flush();
    const total = (record.mock.calls[1]?.[0] as VisitStatRow[]).find((r) => r.dimension === "total");
    expect(total).toMatchObject({ views: 2, visitors: 2 });
  });
});
