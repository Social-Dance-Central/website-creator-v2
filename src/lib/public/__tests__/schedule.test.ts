import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DAY_ROLLOVER_MINUTES } from "@shared/session-reminders";
import {
  ALL_ROOMS,
  columnCount,
  dayTabParts,
  filterSessions,
  blockColumns,
  blockTime,
  groupBlocks,
  groupRows,
  rowIsSynchronized,
  rowOverlapMinutes,
  rowRiseMinutes,
  rowEndGapMinutes,
  rowEndMinutes as rowEndMinutesOf,
  rowOffsetMinutes,
  initialDayId,
  rankTeams,
  sessionArtists,
  artistByName,
  rowTime,
  scheduleFromContent,
  scheduleFromSections,
  endMinutes,
  sessionDayLabel,
  sessionPlace,
  sessionTime,
  sessionsForDay,
  sessionsForTeam,
  sortMinutes,
  teamGroupUrl,
  toSchedule,
  toSessionListItems,
  type PublicScheduleSession,
} from "../schedule";

const ALL_ON = { teams: true, mySchedule: true } as const;

const base = {
  days: [
    { id: "fri", label: "Friday", date: "2026-11-27" },
    { id: "sat", label: "Saturday", date: "2026-11-28" },
  ],
  rooms: [{ id: "r1", name: "Room 1" }, { id: "r2", name: "Room 2" }, { id: "r3", name: "Room 3" }],
  categories: [{ id: "ws", label: "Workshop", color: "#4B36A0" }, { id: "ev", label: "Event", hideInLegend: true }],
};

function session(over: Partial<PublicScheduleSession> & { id: string }): Record<string, unknown> {
  return { dayId: "sat", title: over.id, roomId: "r1", ...over };
}

describe("toSchedule", () => {
  it("normalizes stored content with defaults", () => {
    const schedule = toSchedule({ ...base, sessions: [session({ id: "a", start: "10:00", end: "11:00" })] });
    expect(schedule.allRoomsLabel).toBe("Main Room");
    expect(schedule.showLegend).toBe(true);
    expect(schedule.enableBookmarks).toBe(true);
    expect(schedule.categories[1]).toEqual({ id: "ev", label: "Event", color: undefined, hideInLegend: true });
    expect(schedule.sessions[0]).toMatchObject({ id: "a", artists: "", start: "10:00", end: "11:00", roomId: "r1" });
  });

  it("reads a subtitle instead of the artists for a session marked \"No artist\"", () => {
    const schedule = toSchedule({ ...base, sessions: [
      { id: "a", dayId: "sat", title: "a", roomId: "r1", artists: "Left over", noArtist: true, subtitle: "Bring water" },
      { id: "b", dayId: "sat", title: "b", roomId: "r1", artists: "Ana", subtitle: "Not shown" },
    ] });
    expect(schedule.sessions[0]).toMatchObject({ artists: "", subtitle: "Bring water" });
    expect(schedule.sessions[1]).toMatchObject({ artists: "Ana", subtitle: undefined });
  });

  it("reads a session's own card background and drops a blank one", () => {
    const schedule = toSchedule({ ...base, sessions: [
      session({ id: "a", background: "https://cdn.example/neon.jpg" }),
      session({ id: "b", background: "   " }),
      session({ id: "c" }),
    ] });
    expect(schedule.sessions[0]?.background).toBe("https://cdn.example/neon.jpg");
    expect(schedule.sessions[1]?.background).toBeUndefined();
    expect(schedule.sessions[2]?.background).toBeUndefined();
  });

  it("tolerates junk and legacy items without ids", () => {
    const schedule = toSchedule({
      days: [null, "x", { label: "Sunday" }],
      rooms: [{ name: "Hall" }],
      sessions: [{ title: "No id", roomId: "gone" }, 42],
      all_rooms_label: "  ",
      show_legend: false,
      enable_bookmarks: false,
    });
    expect(schedule.days).toEqual([{ id: "day-2", label: "Sunday", date: undefined }]);
    expect(schedule.rooms).toEqual([{ id: "room-0", name: "Hall" }]);
    // An unknown room spans every room instead of disappearing.
    expect(schedule.sessions).toHaveLength(1);
    expect(schedule.sessions[0]).toMatchObject({ id: "session-0", roomId: ALL_ROOMS });
    expect(schedule.allRoomsLabel).toBe("Main Room");
    expect(schedule.showLegend).toBe(false);
    expect(schedule.enableBookmarks).toBe(false);
  });

  it("normalizes levels and keeps a session's level only when it exists", () => {
    const schedule = toSchedule({
      ...base,
      levels: [{ id: "open", label: "Open level", color: " #15803D " }, { label: "Advanced" }, "junk"],
      sessions: [session({ id: "a", levelId: "open" }), session({ id: "b", levelId: "gone" }), session({ id: "c" })],
    });
    expect(schedule.levels).toEqual([
      { id: "open", label: "Open level", color: "#15803D" },
      { id: "level-1", label: "Advanced", color: undefined },
    ]);
    expect(schedule.sessions.map((s) => s.levelId)).toEqual(["open", undefined, undefined]);
    expect(schedule.showFilters).toBe(true);
    expect(toSchedule({ show_filters: false }).showFilters).toBe(false);
  });

  it("keeps a session's category only when it exists, like levels and teams", () => {
    const schedule = toSchedule({
      ...base,
      sessions: [session({ id: "a", categoryId: "ws" }), session({ id: "b", categoryId: "deleted" }), session({ id: "c" })],
    });
    expect(schedule.sessions.map((s) => s.categoryId)).toEqual(["ws", undefined, undefined]);
  });

  it("filters sessions by level and category, unset filters matching everything", () => {
    const schedule = toSchedule({
      ...base,
      levels: [{ id: "open", label: "Open level" }, { id: "inter", label: "Intermediate" }],
      sessions: [
        session({ id: "a", levelId: "open", categoryId: "ws" }),
        session({ id: "b", levelId: "inter", categoryId: "ws" }),
        session({ id: "c", categoryId: "ev" }),
      ],
    });
    const ids = (filters: Parameters<typeof filterSessions>[1]) => filterSessions(schedule.sessions, filters).map((s) => s.id);
    expect(ids({})).toEqual(["a", "b", "c"]);
    expect(ids({ levelId: "open" })).toEqual(["a"]);
    expect(ids({ categoryId: "ws" })).toEqual(["a", "b"]);
    expect(ids({ levelId: "inter", categoryId: "ws" })).toEqual(["b"]);
    // A session without a level never matches a level filter.
    expect(ids({ levelId: "open", categoryId: "ev" })).toEqual([]);
  });

  it("reads the competition logo, treating blanks as unset", () => {
    expect(toSchedule({ competition_logo: " https://cdn.test/logo.png ", competition_logo_alt: "Neon Reign" })).toMatchObject({
      competitionLogo: "https://cdn.test/logo.png",
      competitionLogoAlt: "Neon Reign",
    });
    const blank = toSchedule({ competition_logo: "  ", competition_logo_alt: "" });
    expect(blank.competitionLogo).toBeUndefined();
    expect(blank.competitionLogoAlt).toBeUndefined();
  });
});

describe("ordering", () => {
  it("counts times before 06:00 as after midnight", () => {
    expect(sortMinutes("23:30")).toBeLessThan(sortMinutes("00:00") ?? 0);
    expect(sortMinutes("05:59")).toBeGreaterThan(sortMinutes("06:00") ?? 0);
    expect(sortMinutes("After shows")).toBeUndefined();
  });

  it("sorts by start and keeps untimed sessions after the one before them", () => {
    const { sessions } = toSchedule({
      ...base,
      sessions: [
        session({ id: "party", start: "00:00", roomId: ALL_ROOMS }),
        session({ id: "show", start: "22:00", roomId: ALL_ROOMS }),
        session({ id: "after", timeLabel: "After shows", roomId: ALL_ROOMS }),
        session({ id: "morning", start: "10:00" }),
        session({ id: "other-day", dayId: "fri", start: "09:00" }),
      ],
    });
    expect(sessionsForDay(sessions, "sat").map((s) => s.id)).toEqual(["morning", "show", "after", "party"]);
  });
});

describe("grid", () => {
  const { sessions, rooms } = toSchedule({
    ...base,
    sessions: [
      session({ id: "a", start: "10:00", end: "11:00", roomId: "r1" }),
      session({ id: "b", start: "10:00", end: "11:00", roomId: "r3" }),
      session({ id: "c", start: "10:00", end: "11:00", roomId: "r3" }),
      session({ id: "lunch", start: "12:00", roomId: ALL_ROOMS }),
      session({ id: "d", start: "13:00", end: "13:45", roomId: "r2" }),
      session({ id: "e", start: "13:00", end: "14:00", roomId: "r1" }),
    ],
  });
  const day = sessionsForDay(sessions, "sat");

  it("groups same-start sessions, never two in one room, all-rooms alone", () => {
    const rows = groupRows(day, rooms);
    expect(rows.map((r) => r.items.map((s) => s.id))).toEqual([["a", "b"], ["c"], ["lunch"], ["d", "e"]]);
    expect(rowTime(rows[0]!)).toBe("10:00-11:00");
    // Different end times: the row shows the shared start; the 13:45 card ends 15 min before 14:00.
    expect(rowTime(rows[3]!)).toBe("13:00");
    expect(rows[3]!.items.map((s) => rowEndGapMinutes(rows[3]!, s))).toEqual([15, 0]);
  });

  it("a session starting ≤30 min into a running row joins it, offset by the gap", () => {
    const staggered = toSchedule({
      ...base,
      sessions: [
        session({ id: "a", start: "10:00", end: "11:30", roomId: "r1" }),
        session({ id: "b", start: "10:15", end: "11:45", roomId: "r2" }),
        session({ id: "c", start: "10:25", end: "11:00", roomId: "r3" }),
        // Same start as "c" but room r3 is taken → its own row.
        session({ id: "c2", start: "10:25", end: "11:00", roomId: "r3" }),
        // Starts after "c" ended → not concurrent with the whole row → its own row.
        session({ id: "late", start: "12:00", end: "13:00", roomId: "r1" }),
        session({ id: "near", start: "12:20", end: "13:00", roomId: "r2" }),
        // 30 min still merges (the limit is inclusive); an all-rooms session is never merged.
        session({ id: "x", start: "14:00", end: "15:30", roomId: "r1" }),
        session({ id: "y", start: "14:30", end: "15:30", roomId: "r2" }),
        session({ id: "z", start: "14:40", end: "15:00", roomId: ALL_ROOMS }),
        // 31 min: a new row.
        session({ id: "p", start: "15:00", end: "15:45", roomId: "r1" }),
        session({ id: "q", start: "15:31", end: "15:45", roomId: "r2" }),
        // No end on the row's session → unknown overlap → separate rows.
        session({ id: "open", start: "16:00", roomId: "r1" }),
        session({ id: "soon", start: "16:10", end: "17:00", roomId: "r2" }),
      ],
    });
    const list = sessionsForDay(staggered.sessions, "sat");
    const rows = groupRows(list, staggered.rooms);
    expect(rows.map((r) => r.items.map((s) => s.id)))
      .toEqual([["a", "b", "c"], ["c2"], ["late", "near"], ["x", "y"], ["z"], ["p"], ["q"], ["open"], ["soon"]]);
    expect(rows[0]!.start).toBe("10:00");
    expect(rowTime(rows[0]!)).toBe("10:00");
    expect(rows[0]!.items.map((s) => rowOffsetMinutes(rows[0]!, s))).toEqual([0, 15, 25]);
    expect(rowOffsetMinutes(rows[2]!, rows[2]!.items[1]!)).toBe(20);
    // Ends differ too: the gap to the row's latest end (11:45), for the bottom misalignment.
    expect(rows[0]!.items.map((s) => rowEndGapMinutes(rows[0]!, s))).toEqual([15, 0, 45]);
    // An open-ended session has no gap and is ignored as a row end.
    expect(rowEndGapMinutes(rows[7]!, rows[7]!.items[0]!)).toBe(0);
  });

  it("chains overlapping staggered rows into one block with a time span, columns shared, rows rising by their overlap", () => {
    const bb = toSchedule({
      ...base,
      sessions: [
        // Bachata Beyond Friday: rooms staggered by 30 min, slots 15 min apart.
        session({ id: "boost", start: "18:00", end: "19:00", roomId: "r2" }),
        session({ id: "dance", start: "18:30", end: "19:30", roomId: "r1" }),
        session({ id: "move", start: "19:15", end: "20:45", roomId: "r2" }),
        session({ id: "touch", start: "19:45", end: "20:45", roomId: "r1" }),
        session({ id: "rumble", start: "21:00", end: "22:00", roomId: "r1" }),
        // A synchronized slot that still overlaps the row before it starts a new block.
        session({ id: "x", start: "22:30", end: "23:30", roomId: "r1" }),
        session({ id: "y", start: "23:00", end: "23:30", roomId: "r2" }),
        session({ id: "p", start: "23:15", end: "23:45", roomId: "r1" }),
        session({ id: "q", start: "23:15", end: "23:45", roomId: "r3" }),
      ],
    });
    const rows = groupRows(sessionsForDay(bb.sessions, "sat"), bb.rooms);
    expect(rows.map((r) => r.items.map((s) => s.id))).toEqual([["boost", "dance"], ["move", "touch"], ["rumble"], ["x", "y"], ["p", "q"]]);
    const blocks = groupBlocks(rows);
    expect(blocks.map((b) => b.map((r) => r.start))).toEqual([["18:00", "19:15"], ["21:00"], ["22:30"], ["23:15"]]);
    expect(blocks.map(blockTime)).toEqual(["18:00-20:45", "21:00-22:00", "22:30-23:30", "23:15-23:45"]);
    expect(blockColumns(blocks[0]!, bb.rooms)).toEqual([1, 2]);
    expect(blockColumns(blocks[3]!, bb.rooms)).toEqual([1, 3]);
    expect(rowIsSynchronized(rows[0]!)).toBe(false);
    expect(rowIsSynchronized(rows[4]!)).toBe(true);
    // 19:15 starts 15 min before the 18:00 row's latest end (19:30); every room then sits
    // exactly its break apart: room 2 ends 30 min early + 0 offset − 15 = 15 min; room 1 0 + 30 − 15 = 15.
    expect(rowOverlapMinutes(rows[0]!, rows[1]!)).toBe(15);
    expect(rowRiseMinutes(rows[0]!, rows[1]!, bb.rooms)).toBe(15);
    // The rise is capped by the tightest room: with the 18:00 card running to 19:30 too, room 2's cards would touch.
    const tight = toSchedule({ ...base, sessions: [
      session({ id: "a", start: "18:00", end: "19:30", roomId: "r2" }),
      session({ id: "b", start: "18:30", end: "19:30", roomId: "r1" }),
      session({ id: "c", start: "19:15", end: "20:45", roomId: "r2" }),
      session({ id: "d", start: "19:45", end: "20:45", roomId: "r1" }),
    ] });
    const tightRows = groupRows(sessionsForDay(tight.sessions, "sat"), tight.rooms);
    expect(rowRiseMinutes(tightRows[0]!, tightRows[1]!, tight.rooms)).toBe(0);
    // No overlap → no rise.
    expect(rowRiseMinutes(rows[1]!, rows[2]!, bb.rooms)).toBe(0);
  });

  it("uses as many columns as the right-most room in use", () => {
    expect(columnCount(day, rooms)).toBe(3);
    expect(columnCount(day.filter((s) => s.id === "lunch"), rooms)).toBe(1);
  });
});

describe("an end after the 06:00 rollover reads as the same night", () => {
  it("moves an end that sorts before its own start a day on", () => {
    expect(endMinutes({ start: "02:00", end: "07:00" })).toBe(7 * 60 + 24 * 60);
    expect(endMinutes({ start: "22:00", end: "23:00" })).toBe(23 * 60);
    expect(endMinutes({ start: "22:00", end: "02:00" })).toBe(sortMinutes("02:00"));
    // An overnight end that makes a plausible session moves a day on; a typo (a 23 h session) stays as written.
    expect(endMinutes({ start: "22:00", end: "07:00" })).toBe(7 * 60 + 24 * 60);
    expect(endMinutes({ start: "14:00", end: "13:30" })).toBe(13 * 60 + 30);
    expect(endMinutes({ start: "10:00", end: undefined })).toBeUndefined();
    expect(endMinutes({ start: undefined, end: "07:00" })).toBe(7 * 60);
  });

  it("draws the longer 02:00-07:00 party as the longer card and keeps its row staggering", () => {
    const night = toSchedule({
      ...base,
      sessions: [
        session({ id: "party", start: "02:00", end: "07:00", roomId: "r1" }),
        session({ id: "short", start: "02:00", end: "03:00", roomId: "r2" }),
        session({ id: "later", start: "02:20", end: "03:30", roomId: "r3" }),
      ],
    });
    const [row] = groupRows(sessionsForDay(night.sessions, "sat"), night.rooms);
    expect(row!.items.map((s) => s.id)).toEqual(["party", "short", "later"]);
    const gap = (id: string) => rowEndGapMinutes(row!, row!.items.find((s) => s.id === id)!);
    expect([gap("party"), gap("short")]).toEqual([0, 240]);
    expect(rowEndMinutesOf(row!)).toBe(31 * 60);
    expect(blockTime([row!])).toBe("02:00-07:00");
  });
});

describe("labels", () => {
  const schedule = toSchedule({ ...base, all_rooms_label: "Main Hall" });

  it("formats session time", () => {
    const s = (over: Record<string, unknown>) => toSchedule({ ...base, sessions: [session({ id: "x", ...over })] }).sessions[0]!;
    expect(sessionTime(s({ start: "10:00", end: "11:00" }))).toBe("10:00-11:00");
    expect(sessionTime(s({ start: "00:00" }))).toBe("00:00");
    expect(sessionTime(s({ start: "22:00", timeLabel: "After shows" }))).toBe("After shows");
  });

  it("resolves the place", () => {
    const [inRoom, everywhere, offsite] = toSchedule({
      ...base,
      all_rooms_label: "Main Hall",
      sessions: [
        session({ id: "1", roomId: "r2" }),
        session({ id: "2", roomId: ALL_ROOMS }),
        session({ id: "3", roomId: ALL_ROOMS, location: "City Center" }),
      ],
    }).sessions;
    expect(sessionPlace(inRoom!, schedule)).toBe("Room 2");
    expect(sessionPlace(everywhere!, schedule)).toBe("Main Hall");
    expect(sessionPlace(offsite!, schedule)).toBe("City Center");
  });

  it("builds day tabs", () => {
    expect(dayTabParts({ id: "fri", label: "Friday", date: "2026-11-27" })).toEqual({ big: "27", small: "FRI" });
    expect(dayTabParts({ id: "x", label: "Day one" })).toEqual({ big: "Day one", small: "" });
  });
});

describe("the stock all-rooms label", () => {
  const sessions = [session({ id: "party", roomId: ALL_ROOMS }), session({ id: "gone", roomId: "nope" })];

  it("is written in the site language and stays English without one", () => {
    expect(toSchedule({ ...base, sessions }).allRoomsLabel).toBe("Main Room");
    expect(toSchedule({ ...base, sessions }, "es").allRoomsLabel).toBe("Sala principal");
    expect(toSchedule({ ...base, sessions }, "fr-CA").allRoomsLabel).toBe("Salle principale");
    expect(toSchedule({ ...base, sessions }, "ja").allRoomsLabel).toBe("Main Room");
  });

  it("reaches every place the label is printed (cards, popup, lists, share image)", () => {
    const es = scheduleFromContent({ ...base, sessions }, { ...ALL_ON, language: "es" });
    expect(es.allRoomsLabel).toBe("Sala principal");
    expect(es.sessions.map((s) => sessionPlace(s, es))).toEqual(["Sala principal", "Sala principal"]);
    const fromSections = scheduleFromSections([{ type: "schedule", content: { ...base, sessions } }], { ...ALL_ON, language: "de" });
    expect(fromSections.allRoomsLabel).toBe("Hauptsaal");
  });

  it("keeps an explicitly set label as written, whatever the language", () => {
    expect(toSchedule({ ...base, sessions, all_rooms_label: "  Main hall " }, "es").allRoomsLabel).toBe("Main hall");
    expect(toSchedule({ ...base, sessions, all_rooms_label: "   " }, "es").allRoomsLabel).toBe("Sala principal");
  });
});

describe("initialDayId", () => {
  const days = toSchedule(base).days;

  it("opens on today during the festival, else the first day", () => {
    expect(initialDayId(days, new Date(2026, 10, 28, 9))).toBe("sat");
    expect(initialDayId(days, new Date(2026, 5, 1))).toBe("fri");
    expect(initialDayId([], new Date())).toBeUndefined();
  });

  it("uses the festival's date in its time zone when the page sets one", () => {
    // Friday noon UTC is Friday 13:00 in Madrid.
    const fridayNoon = new Date(Date.UTC(2026, 10, 27, 12, 0));
    expect(initialDayId(days, fridayNoon, "Europe/Madrid")).toBe("fri");
    // 08:00 UTC on Saturday is 09:00 Saturday in Madrid but 03:00 in Bogotá: still Friday's night there.
    const saturdayMorning = new Date(Date.UTC(2026, 10, 28, 8, 0));
    expect(initialDayId(days, saturdayMorning, "Europe/Madrid")).toBe("sat");
    expect(initialDayId(days, saturdayMorning, "America/Bogota")).toBe("fri");
    // Before the festival in the zone → the first day.
    expect(initialDayId(days, new Date(Date.UTC(2026, 10, 26, 22, 0)), "America/Bogota")).toBe("fri");
  });

  describe("festival nights run until the 06:00 rollover", () => {
    const nights = [
      { id: "fri", label: "Friday", date: "2026-11-27" },
      { id: "sat", label: "Saturday", date: "2026-11-28" },
      { id: "sun", label: "Sunday", date: "2026-11-29" },
    ];
    const madrid = (day: number, hour: number, minute = 0) =>
      // Europe/Madrid is UTC+1 in November.
      new Date(Date.UTC(2026, 10, day, hour - 1, minute));

    it("keeps the previous day's tab at 00:30 and switches at 06:00", () => {
      expect(initialDayId(nights, madrid(28, 0, 30), "Europe/Madrid")).toBe("fri");
      expect(initialDayId(nights, madrid(28, 5, 59), "Europe/Madrid")).toBe("fri");
      expect(initialDayId(nights, madrid(28, 6, 0), "Europe/Madrid")).toBe("sat");
      expect(initialDayId(nights, madrid(28, 23, 59), "Europe/Madrid")).toBe("sat");
    });

    it("stays on the last day through the last night, and after the festival (not back on the first)", () => {
      expect(initialDayId(nights, madrid(30, 1, 0), "Europe/Madrid")).toBe("sun");
      expect(initialDayId(nights, madrid(30, 5, 59), "Europe/Madrid")).toBe("sun");
      // The festival is over: the LAST day, never day one.
      expect(initialDayId(nights, madrid(30, 6, 0), "Europe/Madrid")).toBe("sun");
      expect(initialDayId(nights, madrid(30, 12, 0), "Europe/Madrid")).toBe("sun");
      expect(initialDayId(nights, new Date(Date.UTC(2027, 0, 5)), "Europe/Madrid")).toBe("sun");
    });

    it("opens on the first day before the festival, and the next day in a gap between days", () => {
      expect(initialDayId(nights, madrid(20, 12, 0), "Europe/Madrid")).toBe("fri");
      // Friday 02:00 is still Thursday's night: the festival has not started.
      expect(initialDayId(nights, madrid(27, 2, 0), "Europe/Madrid")).toBe("fri");
      const gap = [nights[0]!, nights[2]!];
      expect(initialDayId(gap, madrid(28, 12, 0), "Europe/Madrid")).toBe("sun");
      expect(initialDayId(gap, madrid(28, 3, 0), "Europe/Madrid")).toBe("fri");
    });

    it("ignores days without a valid date and falls back to the first day when none has one", () => {
      expect(initialDayId([{ id: "a", label: "A" }, { id: "b", label: "B", date: "soon" }], madrid(28, 12, 0), "Europe/Madrid")).toBe("a");
      expect(initialDayId([{ id: "a", label: "A" }, ...nights], madrid(29, 12, 0), "Europe/Madrid")).toBe("sun");
    });

    it("reads the wall clock in the zone, so a DST change between midnight and 06:00 cannot shift it", () => {
      const springDays = [
        { id: "a", label: "Sat", date: "2026-03-28" },
        { id: "b", label: "Sun", date: "2026-03-29" },
      ];
      // Madrid springs forward at 01:00 UTC on 29 March: 03:59 UTC = 05:59 CEST (night of the 28th), 04:00 UTC = 06:00 CEST.
      expect(initialDayId(springDays, new Date(Date.UTC(2026, 2, 29, 3, 59)), "Europe/Madrid")).toBe("a");
      expect(initialDayId(springDays, new Date(Date.UTC(2026, 2, 29, 4, 0)), "Europe/Madrid")).toBe("b");
      const autumnDays = [
        { id: "a", label: "Sat", date: "2026-10-24" },
        { id: "b", label: "Sun", date: "2026-10-25" },
        { id: "c", label: "Mon", date: "2026-10-26" },
      ];
      // ... and falls back at 01:00 UTC on 25 October: 04:59 UTC = 05:59 CET, 05:00 UTC = 06:00 CET.
      expect(initialDayId(autumnDays, new Date(Date.UTC(2026, 9, 25, 4, 59)), "Europe/Madrid")).toBe("a");
      expect(initialDayId(autumnDays, new Date(Date.UTC(2026, 9, 25, 5, 0)), "Europe/Madrid")).toBe("b");
      // The repeated 02:30 (CEST then CET) is the same night either time.
      expect(initialDayId(autumnDays, new Date(Date.UTC(2026, 9, 25, 0, 30)), "Europe/Madrid")).toBe("a");
      expect(initialDayId(autumnDays, new Date(Date.UTC(2026, 9, 25, 1, 30)), "Europe/Madrid")).toBe("a");
    });

    it("applies the same rollover to the visitor's own clock when the page has no zone", () => {
      expect(initialDayId(nights, new Date(2026, 10, 28, 0, 30))).toBe("fri");
      expect(initialDayId(nights, new Date(2026, 10, 28, 6, 0))).toBe("sat");
      expect(initialDayId(nights, new Date(2026, 10, 30, 1, 0))).toBe("sun");
      expect(initialDayId(nights, new Date(2026, 11, 20, 12, 0))).toBe("sun");
    });
  });

  it("falls back to the visitor's date without a valid zone", () => {
    const local = new Date(2026, 10, 28, 9);
    expect(initialDayId(days, local, undefined)).toBe("sat");
    expect(initialDayId(days, local, "")).toBe("sat");
    expect(initialDayId(days, local, "Mars/Olympus")).toBe("sat");
  });
});

describe("day rollover is shared with bookmark reminders", () => {
  it("uses the shared 06:00 rollover", () => {
    expect(DAY_ROLLOVER_MINUTES).toBe(6 * 60);
    expect(sortMinutes("05:59")).toBe(5 * 60 + 59 + 24 * 60);
    expect(sortMinutes("06:00")).toBe(6 * 60);
  });
});

describe("teams", () => {
  const content = {
    ...base,
    teams: [{ id: "pir", name: "Piroufae", color: "#1FAF7B" }, { name: "No id" }, "junk"],
    sessions: [
      session({ id: "b", dayId: "sat", start: "18:00", teamId: "pir" }),
      session({ id: "a", dayId: "fri", start: "20:00", teamId: "pir" }),
      session({ id: "c", dayId: "sat", start: "10:00", teamId: "gone" }),
    ],
  };

  it("normalizes teams and drops links to missing ones", () => {
    const schedule = toSchedule(content);
    expect(schedule.teams).toEqual([
      { id: "pir", name: "Piroufae", fullName: "Piroufae", tagline: undefined, color: "#1FAF7B", emblem: undefined, logo: undefined, background: undefined, points: 0 },
      expect.objectContaining({ id: "team-1", name: "No id", fullName: "No id" }),
    ]);
    expect(schedule.sessions.find((s) => s.id === "c")?.teamId).toBeUndefined();
  });

  it("lists a team's sessions in day then time order", () => {
    const schedule = toSchedule(content);
    expect(sessionsForTeam(schedule, "pir").map((s) => s.id)).toEqual(["a", "b"]);
    expect(sessionDayLabel(schedule.sessions[0]!, schedule)).toBe("Saturday");
  });

  it("reads the page's first schedule section", () => {
    const sections = [
      { type: "about", sort_order: 0, content: {} },
      { type: "schedule", sort_order: 9, content: { days: [{ id: "late", label: "Late" }] } },
      { type: "schedule", sort_order: 3, content },
    ];
    expect(scheduleFromSections(sections, ALL_ON).teams[0]?.id).toBe("pir");
    expect(scheduleFromSections(undefined, ALL_ON).days).toEqual([]);
  });

  it("reads the first SHOWN schedule section, falling back to the first when all are hidden", () => {
    const draft = { days: [{ id: "draft", label: "Draft" }] };
    const live = { days: [{ id: "live", label: "Live" }] };
    const days = (sections: { type: string; sort_order?: number; show?: boolean; content?: unknown }[]) =>
      scheduleFromSections(sections, ALL_ON).days.map((d) => d.id);
    expect(days([
      { type: "schedule", sort_order: 1, show: false, content: draft },
      { type: "schedule", sort_order: 2, show: true, content: live },
    ])).toEqual(["live"]);
    // `show` absent counts as shown (the reminder plan only skips `show === false`).
    expect(days([
      { type: "schedule", sort_order: 1, content: live },
      { type: "schedule", sort_order: 2, content: draft },
    ])).toEqual(["live"]);
    expect(days([
      { type: "schedule", sort_order: 2, show: false, content: live },
      { type: "schedule", sort_order: 1, show: false, content: draft },
    ])).toEqual(["draft"]);
  });

  it("drops teams and session team links when teams are off", () => {
    const sections = [{ type: "schedule", sort_order: 0, content }];
    const schedule = scheduleFromSections(sections, { teams: false, mySchedule: true });
    expect(schedule.teams).toEqual([]);
    expect(schedule.sessions.every((s) => s.teamId === undefined)).toBe(true);
  });

  it("reads points from numbers and numeric strings, else 0", () => {
    const schedule = toSchedule({
      teams: [
        { id: "a", name: "A", points: 12 },
        { id: "b", name: "B", points: "30" },
        { id: "c", name: "C", points: "lots" },
        { id: "d", name: "D", points: Number.NaN },
      ],
    });
    expect(schedule.teams.map((t) => t.points)).toEqual([12, 30, 0, 0]);
  });

  it("ranks teams by points, ties keeping the editor order", () => {
    const schedule = toSchedule({
      teams: [
        { id: "a", name: "A", points: 5 },
        { id: "b", name: "B", points: 9 },
        { id: "c", name: "C", points: 5 },
      ],
    });
    expect(rankTeams(schedule.teams).map((t) => t.id)).toEqual(["b", "a", "c"]);
  });
});

describe("toSessionListItems", () => {
  it("keeps known kinds with ids", () => {
    expect(toSessionListItems([
      { id: "x", kind: "heading", text: " Battles " },
      { kind: "team", sessionId: "s1" },
      { kind: "nope" },
      null,
    ])).toEqual([
      { id: "x", kind: "heading", sessionId: undefined, text: "Battles", detail: undefined },
      { id: "item-1", kind: "team", sessionId: "s1", text: undefined, detail: undefined },
    ]);
  });
});

describe("artists", () => {
  const schedule = toSchedule({
    artists: [
      { id: "ola", name: "Ola", photo: "https://cdn.test/ola.webp", linkImage: "https://cdn.test/ola-card.webp", linkUrl: "https://ola.example" },
      { id: "jai", name: "Jaiden", aliases: "Jaden, Jay", photo: "https://cdn.test/jai.webp" },
      { id: "tiago", name: "Tiago", photo: "https://cdn.test/tiago.webp" },
      { id: "nophoto", name: "Kim" },
      "junk",
    ],
  });

  it("keeps only named artists with a photo", () => {
    expect(schedule.artists.map((a) => a.id)).toEqual(["ola", "jai", "tiago"]);
  });

  it("reads the link card (image + url), defaulting to empty strings", () => {
    expect(schedule.artists.map((a) => [a.linkImage, a.linkUrl])).toEqual([
      ["https://cdn.test/ola-card.webp", "https://ola.example"],
      ["", ""],
      ["", ""],
    ]);
  });

  it("matches a profile name to an artist leniently (name/alias, leading words, hyphen/spacing)", () => {
    const id = (name: string | null) => artistByName(schedule.artists, name)?.id ?? null;
    expect(id("Ola")).toBe("ola"); // exact
    expect(id("jay")).toBe("jai"); // alias, case-insensitive
    expect(id("Ola Svensson")).toBe("ola"); // roster first name leads the full profile name
    expect(id("Tiago  Da-Silva")).toBe("tiago"); // extra spaces + hyphen ignored
    expect(id("")).toBeNull();
    expect(id("Notan Artist")).toBeNull(); // no leading-word match
    expect(id("Ol")).toBeNull(); // a partial word is not a match
  });

  it("reads the photo size as a scale, defaulting to 1 and clamping to 50–200%", () => {
    const sized = toSchedule({
      artists: [
        { id: "plain", name: "A", photo: "https://cdn.test/a.webp" },
        { id: "big", name: "B", photo: "https://cdn.test/b.webp", size: 130 },
        { id: "text", name: "C", photo: "https://cdn.test/c.webp", size: "80" },
        { id: "huge", name: "D", photo: "https://cdn.test/d.webp", size: 900 },
        { id: "tiny", name: "E", photo: "https://cdn.test/e.webp", size: 0 },
        { id: "junk", name: "F", photo: "https://cdn.test/f.webp", size: "wide" },
      ],
    });
    expect(sized.artists.map((a) => [a.id, a.scale])).toEqual([
      ["plain", 1],
      ["big", 1.3],
      ["text", 0.8],
      ["huge", 2],
      ["tiny", 0.5],
      ["junk", 1],
    ]);
  });

  it("matches session artist names in written order, by name or alias, case-insensitively", () => {
    expect(sessionArtists({ artists: "Tiago & ola" }, schedule).map((a) => a.id)).toEqual(["tiago", "ola"]);
    expect(sessionArtists({ artists: "Jaden and Ola" }, schedule).map((a) => a.id)).toEqual(["jai", "ola"]);
    expect(sessionArtists({ artists: "Jay, Tiago + Ola / Kim" }, schedule).map((a) => a.id)).toEqual(["jai", "tiago", "ola"]);
  });

  it("splits on the conjunctions of every app language", () => {
    for (const joiner of ["and", "y", "i", "e", "et", "und", "en", "AND", "Und"]) {
      expect(sessionArtists({ artists: `Ola ${joiner} Tiago` }, schedule).map((a) => a.id), joiner).toEqual(["ola", "tiago"]);
    }
    // A conjunction inside a word, or a name that merely contains one, is not a separator.
    expect(sessionArtists({ artists: "Olaf" }, schedule)).toEqual([]);
    expect(sessionArtists({ artists: "Ola Yin" }, schedule)).toEqual([]);
  });

  it("skips names without a photo and never repeats an artist", () => {
    expect(sessionArtists({ artists: "All Artists" }, schedule)).toEqual([]);
    expect(sessionArtists({ artists: "Ola & Ola" }, schedule).map((a) => a.id)).toEqual(["ola"]);
    expect(sessionArtists({ artists: "Olaf" }, schedule)).toEqual([]);
  });
});

describe("scheduleFromContent (the one schedule normalizer)", () => {
  const content = {
    days: [{ id: "sat", label: "Saturday" }],
    rooms: [{ id: "r1", name: "Room 1" }],
    teams: [{ id: "pir", name: "Piroufae" }],
    sessions: [{ id: "s", dayId: "sat", title: "Styling", start: "16:15", roomId: "r1", teamId: "pir" }],
    enable_bookmarks: true,
    competition_logo: "https://cdn.test/cup.png",
  };

  it("reads the whole content bag, so every field reaches the renderers", () => {
    const schedule = scheduleFromContent(content, ALL_ON);
    expect(schedule).toEqual({ ...toSchedule(content), timeZone: undefined });
    expect(schedule.competitionLogo).toBe("https://cdn.test/cup.png");
  });

  it("Teams & scores off: no teams, and no session keeps its team", () => {
    const schedule = scheduleFromContent(content, { teams: false, mySchedule: true });
    expect(schedule.teams).toEqual([]);
    expect(schedule.sessions[0]?.teamId).toBeUndefined();
    expect(scheduleFromContent(content, ALL_ON).sessions[0]?.teamId).toBe("pir");
  });

  it("My schedule off: no bookmarks whatever the section says; on: the section decides", () => {
    expect(scheduleFromContent(content, { teams: true, mySchedule: false }).enableBookmarks).toBe(false);
    expect(scheduleFromContent({ ...content, enable_bookmarks: false }, ALL_ON).enableBookmarks).toBe(false);
    expect(scheduleFromContent(content, ALL_ON).enableBookmarks).toBe(true);
  });

  it("carries the festival's time zone for the day to open on", () => {
    expect(scheduleFromContent(content, { ...ALL_ON, timeZone: "Europe/Prague" }).timeZone).toBe("Europe/Prague");
    expect(scheduleFromContent(content, { ...ALL_ON, timeZone: " " }).timeZone).toBeUndefined();
  });

  it("never throws on raw exported JSON: missing content, or lists that are not arrays", () => {
    expect(scheduleFromContent(undefined, ALL_ON).days).toEqual([]);
    expect(scheduleFromContent([1, 2], ALL_ON).sessions).toEqual([]);
    const odd = scheduleFromContent({ days: "fri", rooms: { r1: 1 }, sessions: 3, teams: null, artists: "x" }, ALL_ON);
    expect([odd.days, odd.rooms, odd.sessions, odd.teams, odd.artists]).toEqual([[], [], [], [], []]);
  });

  it("is the only normalizer production code calls (toSchedule is for tests and fixtures)", () => {
    const root = path.resolve(import.meta.dirname, "../../..");
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name !== "__tests__" && entry.name !== "test") walk(full);
        } else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) && /\btoSchedule\(/.test(readFileSync(full, "utf8"))) {
          offenders.push(path.relative(root, full));
        }
      }
    };
    walk(root);
    expect(offenders).toEqual(["lib/public/schedule.ts"]);
  });
});

describe("teamGroupUrl", () => {
  it("keeps a WhatsApp group invite without the share link's query string", () => {
    expect(teamGroupUrl(" https://chat.whatsapp.com/BLcL9H2Vo0BImTdc8cvOTP?s=cl&p=i&iam=2 ")).toBe("https://chat.whatsapp.com/BLcL9H2Vo0BImTdc8cvOTP");
    expect(teamGroupUrl("https://chat.whatsapp.com/invite/AbCdEfGhIj123")).toBe("https://chat.whatsapp.com/AbCdEfGhIj123");
  });

  it("drops anything that is not a group invite", () => {
    for (const bad of ["", "https://example.com/chat.whatsapp.com/AbCdEfGhIj123", "http://chat.whatsapp.com/AbCdEfGhIj123", "javascript:alert(1)", "https://wa.me/34600000000", 42, undefined]) {
      expect(teamGroupUrl(bad)).toBeUndefined();
    }
  });

  it("reaches the app's teams", () => {
    const schedule = toSchedule({ teams: [{ id: "t", name: "Red", groupUrl: "https://chat.whatsapp.com/AbCdEfGhIj123?s=cl" }, { id: "u", name: "Blue", groupUrl: "nope" }] });
    expect(schedule.teams.map((t) => t.groupUrl)).toEqual(["https://chat.whatsapp.com/AbCdEfGhIj123", undefined]);
  });
});
