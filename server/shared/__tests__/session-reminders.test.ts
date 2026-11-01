// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  BOOKMARK_KEY_RE,
  DAY_ROLLOVER_MINUTES,
  REMINDER_LEAD_MINUTES,
  addDays,
  bookmarkKey,
  isValidTimeZone,
  sessionStartInstant,
  zonedIsoDate,
  zonedTimeToInstant,
} from "../session-reminders.js";

const iso = (instant: number | null) => (instant === null ? null : new Date(instant).toISOString());

describe("zonedTimeToInstant", () => {
  it("converts festival wall-clock time with the zone's offset in force (summer and winter)", () => {
    expect(iso(zonedTimeToInstant("2026-07-10", "18:00", "Europe/Madrid"))).toBe("2026-07-10T16:00:00.000Z"); // CEST +2
    expect(iso(zonedTimeToInstant("2026-11-27", "18:00", "Europe/Madrid"))).toBe("2026-11-27T17:00:00.000Z"); // CET +1
    expect(iso(zonedTimeToInstant("2026-07-10", "00:00", "UTC"))).toBe("2026-07-10T00:00:00.000Z");
  });

  it("handles zones without DST and with non-hour offsets", () => {
    expect(iso(zonedTimeToInstant("2026-07-10", "18:00", "Asia/Tokyo"))).toBe("2026-07-10T09:00:00.000Z");
    expect(iso(zonedTimeToInstant("2026-01-10", "18:00", "Asia/Tokyo"))).toBe("2026-01-10T09:00:00.000Z");
    expect(iso(zonedTimeToInstant("2026-03-29", "02:30", "America/Bogota"))).toBe("2026-03-29T07:30:00.000Z");
    expect(iso(zonedTimeToInstant("2026-07-10", "18:00", "Asia/Kolkata"))).toBe("2026-07-10T12:30:00.000Z");
  });

  describe("Europe/Madrid spring-forward weekend (2026-03-29: 02:00 → 03:00)", () => {
    it("a time in the gap moves forward by the gap (02:30 → 03:30 CEST)", () => {
      expect(iso(zonedTimeToInstant("2026-03-29", "02:30", "Europe/Madrid"))).toBe("2026-03-29T01:30:00.000Z");
      expect(iso(zonedTimeToInstant("2026-03-29", "02:00", "Europe/Madrid"))).toBe("2026-03-29T01:00:00.000Z");
    });

    it("times either side of the gap keep their own offsets", () => {
      expect(iso(zonedTimeToInstant("2026-03-29", "01:59", "Europe/Madrid"))).toBe("2026-03-29T00:59:00.000Z"); // CET
      expect(iso(zonedTimeToInstant("2026-03-29", "03:00", "Europe/Madrid"))).toBe("2026-03-29T01:00:00.000Z"); // CEST
      expect(iso(zonedTimeToInstant("2026-03-28", "22:00", "Europe/Madrid"))).toBe("2026-03-28T21:00:00.000Z");
      expect(iso(zonedTimeToInstant("2026-03-29", "22:00", "Europe/Madrid"))).toBe("2026-03-29T20:00:00.000Z");
    });
  });

  describe("Europe/Madrid fall-back weekend (2026-10-25: 03:00 → 02:00)", () => {
    it("a time that happens twice resolves to the earlier one (never a late reminder)", () => {
      expect(iso(zonedTimeToInstant("2026-10-25", "02:30", "Europe/Madrid"))).toBe("2026-10-25T00:30:00.000Z"); // first 02:30, CEST
      expect(iso(zonedTimeToInstant("2026-10-25", "02:00", "Europe/Madrid"))).toBe("2026-10-25T00:00:00.000Z");
    });

    it("times outside the overlap are unambiguous", () => {
      expect(iso(zonedTimeToInstant("2026-10-25", "01:59", "Europe/Madrid"))).toBe("2026-10-24T23:59:00.000Z");
      expect(iso(zonedTimeToInstant("2026-10-25", "03:00", "Europe/Madrid"))).toBe("2026-10-25T02:00:00.000Z");
    });
  });

  it("is deterministic for another zone's overlap (America/New_York, 2026-11-01)", () => {
    expect(iso(zonedTimeToInstant("2026-11-01", "01:30", "America/New_York"))).toBe("2026-11-01T05:30:00.000Z");
  });

  it("rejects malformed dates, times and zones", () => {
    expect(zonedTimeToInstant("2026-02-30", "10:00", "UTC")).toBeNull();
    expect(zonedTimeToInstant("2026-13-01", "10:00", "UTC")).toBeNull();
    expect(zonedTimeToInstant("2026-07-10", "24:00", "UTC")).toBeNull();
    expect(zonedTimeToInstant("2026-07-10", "9", "UTC")).toBeNull();
    expect(zonedTimeToInstant("10/07/2026", "10:00", "UTC")).toBeNull();
    expect(zonedTimeToInstant("2026-07-10", "10:00", "Mars/Olympus")).toBeNull();
  });
});

describe("sessionStartInstant (the schedule's 06:00 rollover)", () => {
  it("puts pre-06:00 starts on the next calendar day", () => {
    expect(DAY_ROLLOVER_MINUTES).toBe(360);
    expect(iso(sessionStartInstant("2026-07-10", "23:30", "Europe/Madrid"))).toBe("2026-07-10T21:30:00.000Z");
    expect(iso(sessionStartInstant("2026-07-10", "00:30", "Europe/Madrid"))).toBe("2026-07-10T22:30:00.000Z");
    expect(iso(sessionStartInstant("2026-07-10", "05:59", "Europe/Madrid"))).toBe("2026-07-11T03:59:00.000Z");
    expect(iso(sessionStartInstant("2026-07-10", "06:00", "Europe/Madrid"))).toBe("2026-07-10T04:00:00.000Z");
  });

  it("crosses midnight into a DST change (Saturday night's 02:30 party on the spring-forward night)", () => {
    expect(iso(sessionStartInstant("2026-03-28", "02:30", "Europe/Madrid"))).toBe("2026-03-29T01:30:00.000Z");
    expect(iso(sessionStartInstant("2026-10-24", "02:30", "Europe/Madrid"))).toBe("2026-10-25T00:30:00.000Z");
  });

  it("crosses month and year ends", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(iso(sessionStartInstant("2026-12-31", "01:00", "UTC"))).toBe("2027-01-01T01:00:00.000Z");
  });

  it("needs a day date and a start time", () => {
    expect(sessionStartInstant(undefined, "18:00", "UTC")).toBeNull();
    expect(sessionStartInstant("2026-07-10", undefined, "UTC")).toBeNull();
    expect(sessionStartInstant("2026-07-10", "TBA", "UTC")).toBeNull();
  });
});

describe("zonedIsoDate / isValidTimeZone", () => {
  it("reads the calendar date in the zone", () => {
    const lateEvening = Date.parse("2026-07-10T23:30:00Z");
    expect(zonedIsoDate(lateEvening, "Europe/Madrid")).toBe("2026-07-11");
    expect(zonedIsoDate(new Date(lateEvening), "America/Bogota")).toBe("2026-07-10");
    expect(zonedIsoDate(Date.parse("2026-01-01T00:00:00Z"), "UTC")).toBe("2026-01-01");
  });

  it("accepts IANA names only", () => {
    expect(isValidTimeZone("Europe/Madrid")).toBe(true);
    expect(isValidTimeZone("UTC")).toBe(true);
    for (const bad of [undefined, null, "", "  ", "Mars/Olympus", 42, "x".repeat(65)]) expect(isValidTimeZone(bad)).toBe(false);
  });
});

describe("bookmark keys", () => {
  it("joins section and session ids, refusing what cannot travel in a PostgREST filter", () => {
    const section = "9b2f8f0e-1c1d-4d39-9d0a-6b0d7c1e2f3a";
    expect(bookmarkKey(section, "session-3")).toBe(`${section}/session-3`);
    expect(bookmarkKey(section, "a7d6e5f4-0000-4000-8000-000000000001")).toBe(`${section}/a7d6e5f4-0000-4000-8000-000000000001`);
    for (const bad of ["", "has space", "comma,", "paren)", "slash/", "x".repeat(100)]) expect(bookmarkKey(section, bad)).toBeNull();
    expect(bookmarkKey("", "s1")).toBeNull();
  });

  it("matches the schema-7 CHECK and the app server's copy", () => {
    const migration = readFileSync(join(process.cwd(), "supabase-app/migrations/0007_session_reminders.sql"), "utf8");
    const inSql = /session_id ~ '([^']+)'/.exec(migration)?.[1];
    const template = readFileSync(join(process.cwd(), "server/worker/templates/server/reminders.mjs"), "utf8");
    const inServer = /const REMINDER_KEY_RE = \/(.+)\/;/.exec(template)?.[1];
    const unescapeSlashes = (source: string | undefined) => (source ?? "").replace(/\\\//g, "/");
    expect(inSql).toBeTruthy();
    expect(unescapeSlashes(BOOKMARK_KEY_RE.source)).toBe(inSql);
    expect(unescapeSlashes(inServer)).toBe(inSql);
  });

  it("reminds 10 minutes ahead", () => {
    expect(REMINDER_LEAD_MINUTES).toBe(10);
  });
});
