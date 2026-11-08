import { describe, expect, it } from "vitest";
import { classesForToday, currentClass, scoreRooms, scoreTimeZone } from "../score-classes";

const content = {
  days: [
    { id: "fri", label: "Friday", date: "2026-11-27" },
    { id: "sat", label: "Saturday", date: "2026-11-28" },
    { id: "tba", label: "Sunday" },
  ],
  rooms: [{ id: "a", name: "Room A" }, { id: "b", name: "Room B" }, { id: "c", name: "Empty room" }],
  sessions: [
    { id: "s2", dayId: "fri", roomId: "a", title: "Bachata 2", artists: "Ola & Tiago", start: "11:00", end: "12:00" },
    { id: "s1", dayId: "fri", roomId: "a", title: "Bachata 1", start: "10:00", end: "11:00" },
    { id: "s3", dayId: "fri", roomId: "b", title: "Salsa", start: "10:30" },
    { id: "party", dayId: "fri", title: "Party", start: "23:00", end: "03:00" },
    { id: "sat1", dayId: "sat", roomId: "b", title: "Styling", start: "10:00", end: "11:30" },
    { id: "nodate", dayId: "tba", roomId: "a", title: "No date", start: "10:00", end: "11:00" },
    { id: "notime", dayId: "fri", roomId: "a", title: "TBA" },
  ],
};
const sections = [
  { id: "draft", type: "schedule", show: false, sort_order: 0, content: { days: [], sessions: [] } },
  { id: "sched", type: "schedule", show: true, sort_order: 1, content },
];
const at = (iso: string) => Date.parse(iso);

describe("score-classes", () => {
  it("lists the shown schedule's rooms with their classes, as instants in the festival's time zone", () => {
    const rooms = scoreRooms(sections, { timeZone: "Europe/Amsterdam", language: "en" });
    expect(rooms.map((r) => r.name)).toEqual(["Room A", "Room B", "Main Room"]);
    const [roomA, roomB, all] = rooms;
    // By start; no date or no time: not scorable.
    expect(roomA?.classes.map((c) => c.sessionRef)).toEqual(["sched/s1", "sched/s2"]);
    expect(roomA?.classes[1]).toMatchObject({ title: "Ola & Tiago · Bachata 2", dayLabel: "Friday", date: "2026-11-27", start: at("2026-11-27T10:00:00Z"), end: at("2026-11-27T11:00:00Z") });
    // No end: an hour.
    expect(roomB?.classes[0]).toMatchObject({ sessionRef: "sched/s3", start: at("2026-11-27T09:30:00Z"), end: at("2026-11-27T10:30:00Z") });
    // An all-rooms session past midnight ends the next morning.
    expect(all?.classes[0]).toMatchObject({ sessionRef: "sched/party", start: at("2026-11-27T22:00:00Z"), end: at("2026-11-28T02:00:00Z") });
  });

  it("has no rooms without a schedule section", () => {
    expect(scoreRooms(undefined, { timeZone: "UTC" })).toEqual([]);
    expect(scoreRooms([{ id: "x", type: "hero" }], { timeZone: "UTC" })).toEqual([]);
  });

  it("marks the class on now and shows today's classes (every day when today has none)", () => {
    const rooms = scoreRooms(sections, { timeZone: "Europe/Amsterdam" });
    const roomB = rooms[1];
    if (!roomB) throw new Error("no room B");
    const friday = classesForToday(roomB, at("2026-11-27T09:20:00Z"), "Europe/Amsterdam");
    expect(friday.today).toBe(true);
    expect(friday.classes.map((c) => c.sessionRef)).toEqual(["sched/s3"]);
    expect(currentClass(friday.classes, at("2026-11-27T09:20:00Z"))?.sessionRef).toBe("sched/s3");
    expect(currentClass(friday.classes, at("2026-11-27T09:00:00Z"))).toBeUndefined();
    expect(currentClass(friday.classes, at("2026-11-27T10:30:00Z"))).toBeUndefined();
    // The class running wins over the next one starting soon.
    const roomA = rooms[0]?.classes ?? [];
    expect(currentClass(roomA, at("2026-11-27T09:50:00Z"))?.sessionRef).toBe("sched/s1");
    expect(currentClass(roomA, at("2026-11-27T10:00:00Z"))?.sessionRef).toBe("sched/s2");
    const before = classesForToday(roomB, at("2026-11-20T12:00:00Z"), "Europe/Amsterdam");
    expect(before).toMatchObject({ today: false });
    expect(before.classes).toHaveLength(2);
  });

  it("uses the festival's time zone, else the phone's", () => {
    expect(scoreTimeZone("Europe/Amsterdam")).toBe("Europe/Amsterdam");
    expect(scoreTimeZone("Nowhere/City")).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
    expect(scoreTimeZone(undefined)).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
  });
});
