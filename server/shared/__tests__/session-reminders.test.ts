// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  BOOKMARK_KEY_RE,
  BOOKMARK_SYNC_MAX,
  DAY_ROLLOVER_MINUTES,
  REMINDER_LEAD_MINUTES,
  ALL_ROOMS,
  DEFAULT_ALL_ROOMS_LABELS,
  addDays,
  bookmarkKey,
  defaultAllRoomsLabel,
  festivalDate,
  festivalMinutes,
  isValidTimeZone,
  scheduleItemIds,
  sessionPlaceOf,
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

describe("festivalMinutes (the one schedule time reading)", () => {
  it("counts pre-06:00 times and past-midnight spellings on from midnight", () => {
    expect(festivalMinutes("06:00")).toBe(360);
    expect(festivalMinutes("23:59")).toBe(23 * 60 + 59);
    expect(festivalMinutes("00:30")).toBe(24 * 60 + 30);
    expect(festivalMinutes(" 24:30 ")).toBe(24 * 60 + 30);
    expect(festivalMinutes("5:59")).toBe(29 * 60 + 59);
    expect(festivalMinutes("29:59")).toBe(29 * 60 + 59);
  });

  it("rejects what no clock shows", () => {
    for (const bad of ["30:00", "99:00", "10:60", "10:75", "TBA", "", "1030", "10:5", undefined]) {
      expect(festivalMinutes(bad)).toBeUndefined();
    }
  });

  it("gives every time it accepts a reminder instant, and only those (ARCH-SCHED-12)", () => {
    for (let h = 0; h < 40; h += 1) {
      for (const m of [0, 30, 59, 60]) {
        const time = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
        const instant = sessionStartInstant("2026-07-10", time, "Europe/Madrid");
        expect(instant !== null, time).toBe(festivalMinutes(time) !== undefined);
      }
    }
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

  it("reads past-midnight spellings (24:30) as that festival night's time (ARCH-SCHED-12)", () => {
    expect(iso(sessionStartInstant("2026-07-10", "24:30", "Europe/Madrid"))).toBe(iso(sessionStartInstant("2026-07-10", "00:30", "Europe/Madrid")));
    expect(iso(sessionStartInstant("2026-07-10", "24:30", "Europe/Madrid"))).toBe("2026-07-10T22:30:00.000Z");
    expect(iso(sessionStartInstant("2026-07-10", "25:00", "UTC"))).toBe("2026-07-11T01:00:00.000Z");
    expect(iso(sessionStartInstant("2026-12-31", "29:59", "UTC"))).toBe("2027-01-01T05:59:00.000Z");
    expect(sessionStartInstant("2026-07-10", "30:00", "UTC")).toBeNull();
    expect(sessionStartInstant("2026-07-10", "10:75", "UTC")).toBeNull();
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

  it("caps synced bookmarks where the festival schema's row-cap trigger does (ARCH-SCHED-5)", () => {
    // The newest supabase-app migration (re)defining app_enforce_row_caps() holds the live cap.
    const dir = join(process.cwd(), "supabase-app/migrations");
    const defining = readdirSync(dir)
      .filter((f) => f.endsWith(".sql"))
      .sort()
      .map((f) => readFileSync(join(dir, f), "utf8"))
      .filter((sql) => /create or replace function public\.app_enforce_row_caps\(\)/i.test(sql));
    const cap = /when 'bookmarks' then (\d+)/.exec(defining.at(-1) ?? "")?.[1];
    expect(cap, "a migration defines the bookmarks row cap").toBeTruthy();
    expect(BOOKMARK_SYNC_MAX).toBe(Number(cap));
  });

  it("reminds 10 minutes ahead", () => {
    expect(REMINDER_LEAD_MINUTES).toBe(10);
  });
});

describe("festivalDate (the festival 'today', ARCH-SCHED-1)", () => {
  it("counts wall-clock times before the 06:00 rollover as the previous festival night", () => {
    // Madrid is UTC+1 in November.
    expect(festivalDate(Date.UTC(2026, 10, 27, 23, 30), "Europe/Madrid")).toBe("2026-11-27"); // Sat 00:30
    expect(festivalDate(Date.UTC(2026, 10, 28, 4, 59), "Europe/Madrid")).toBe("2026-11-27"); // Sat 05:59
    expect(festivalDate(Date.UTC(2026, 10, 28, 5, 0), "Europe/Madrid")).toBe("2026-11-28"); // Sat 06:00
    expect(festivalDate(new Date(Date.UTC(2026, 10, 28, 5, 0)), "Europe/Madrid")).toBe("2026-11-28");
    expect(festivalDate(Date.UTC(2026, 10, 28, 12, 0), "Asia/Tokyo")).toBe("2026-11-28");
    expect(festivalDate(Date.UTC(2026, 10, 28, 12, 0), "America/Bogota")).toBe("2026-11-28");
    // Rolls back across month and year ends.
    expect(festivalDate(Date.UTC(2027, 0, 1, 1, 0), "UTC")).toBe("2026-12-31");
  });

  it("reads the wall clock, not 'minus six hours', across a DST change", () => {
    // Spring forward at 01:00 UTC on 29 March: 04:00 UTC is 06:00 CEST; minus six absolute hours would still be the 28th.
    expect(festivalDate(Date.UTC(2026, 2, 29, 3, 59), "Europe/Madrid")).toBe("2026-03-28");
    expect(festivalDate(Date.UTC(2026, 2, 29, 4, 0), "Europe/Madrid")).toBe("2026-03-29");
    // Fall back at 01:00 UTC on 25 October.
    expect(festivalDate(Date.UTC(2026, 9, 25, 4, 59), "Europe/Madrid")).toBe("2026-10-24");
    expect(festivalDate(Date.UTC(2026, 9, 25, 5, 0), "Europe/Madrid")).toBe("2026-10-25");
  });

  it("uses the runtime's own clock without a valid zone", () => {
    expect(festivalDate(new Date(2026, 10, 28, 0, 30))).toBe("2026-11-27");
    expect(festivalDate(new Date(2026, 10, 28, 6, 0), "")).toBe("2026-11-28");
    expect(festivalDate(new Date(2026, 10, 28, 5, 59), "Mars/Olympus")).toBe("2026-11-27");
  });
});

describe("shared schedule reading rules (ARCH-SCHED-4)", () => {
  it("scheduleItemIds: the stored id trimmed, else positional by list index", () => {
    expect(scheduleItemIds([{}, {}, {}, { id: " abc " }], "session")).toEqual(["session-0", "session-1", "session-2", "abc"]);
    expect(scheduleItemIds([{}, {}, {}, { id: "  " }], "session")[3]).toBe("session-3");
    expect(scheduleItemIds([{}], "room")).toEqual(["room-0"]);
    expect(scheduleItemIds([{}, {}, { id: 7 }], "day")[2]).toBe("day-2");
    // A non-record entry keeps its index (and gets no id).
    expect(scheduleItemIds([null, {}], "day")).toEqual(["", "day-1"]);
  });

  it("scheduleItemIds never gives a positional id another item already uses (ARCH-SCHED-4)", () => {
    expect(scheduleItemIds([{ id: "session-1" }, {}], "session")).toEqual(["session-1", "session-1-2"]);
    // A later stored id is taken too, and a suffix that is itself stored is skipped.
    expect(scheduleItemIds([{}, { id: "session-0" }, { id: "session-0-2" }], "session"))
      .toEqual(["session-0-3", "session-0", "session-0-2"]);
    const ids = scheduleItemIds([{ id: "room-2" }, { id: " room-1 " }, {}, {}], "room");
    expect(ids).toEqual(["room-2", "room-1", "room-2-2", "room-3"]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("sessionPlaceOf: location, else the room, else the all-rooms label", () => {
    const rooms = [{ id: "r1", name: " Room 1 " }, { id: "all", name: "Shadow" }];
    expect(sessionPlaceOf({ location: " Beach ", roomId: "r1" }, rooms, "Main")).toBe("Beach");
    expect(sessionPlaceOf({ roomId: "r1" }, rooms, "Main")).toBe("Room 1");
    expect(sessionPlaceOf({ roomId: ALL_ROOMS }, rooms, "Main")).toBe("Main");
    expect(sessionPlaceOf({ roomId: "gone" }, rooms, "Main")).toBe("Main");
    expect(sessionPlaceOf({}, rooms, "Main")).toBe("Main");
    expect(sessionPlaceOf({ location: "  ", roomId: "gone" }, rooms, "Main")).toBe("Main");
  });

  it("defaultAllRoomsLabel: exact language, base subtag, then English; every notification language has one", () => {
    expect(defaultAllRoomsLabel("es")).toBe("Sala principal");
    expect(defaultAllRoomsLabel("pt-BR")).toBe("Sala principal");
    expect(defaultAllRoomsLabel("de")).toBe("Hauptsaal");
    expect(defaultAllRoomsLabel("ja")).toBe("Main Room");
    expect(defaultAllRoomsLabel(undefined)).toBe("Main Room");
    expect(Object.keys(DEFAULT_ALL_ROOMS_LABELS).sort()).toEqual(["ca", "de", "en", "es", "fr", "it", "nl", "pt"]);
  });
});
