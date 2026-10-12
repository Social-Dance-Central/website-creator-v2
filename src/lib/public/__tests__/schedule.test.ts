import { describe, expect, it } from "vitest";
import {
  ALL_ROOMS,
  columnCount,
  dayTabParts,
  groupRows,
  initialDayId,
  localIsoDate,
  rowTime,
  sessionPlace,
  sessionTime,
  sessionsForDay,
  sortMinutes,
  toSchedule,
  type PublicScheduleSession,
} from "../schedule";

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
    // Different end times: the row shows the shared start.
    expect(rowTime(rows[3]!)).toBe("13:00");
  });

  it("uses as many columns as the right-most room in use", () => {
    expect(columnCount(day, rooms)).toBe(3);
    expect(columnCount(day.filter((s) => s.id === "lunch"), rooms)).toBe(1);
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

describe("initialDayId", () => {
  const days = toSchedule(base).days;

  it("opens on today during the festival, else the first day", () => {
    expect(initialDayId(days, new Date(2026, 10, 28, 9))).toBe("sat");
    expect(initialDayId(days, new Date(2026, 5, 1))).toBe("fri");
    expect(initialDayId([], new Date())).toBeUndefined();
  });

  it("uses the local calendar date", () => {
    expect(localIsoDate(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
  });
});
