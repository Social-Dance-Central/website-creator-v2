import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { nextClass, openClass, SCORE_WINDOW_MINUTES, scoreRooms, scoreTimeZone, scoreWindow } from "../score-classes";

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

  it("drops a session set to 0 points from the scanner but keeps its scorable neighbours", () => {
    const withZero = [
      {
        id: "sched", type: "schedule", show: true, sort_order: 1,
        content: {
          days: [{ id: "fri", label: "Friday", date: "2026-11-27" }],
          rooms: [{ id: "a", name: "Room A" }],
          sessions: [
            { id: "class", dayId: "fri", roomId: "a", title: "Bachata", start: "10:00", end: "11:00" },
            { id: "show", dayId: "fri", roomId: "a", title: "Show", start: "12:00", end: "13:00", points: 0 },
          ],
        },
      },
    ];
    const [roomA] = scoreRooms(withZero, { timeZone: "Europe/Amsterdam", language: "en" });
    expect(roomA?.classes.map((c) => c.sessionRef)).toEqual(["sched/class"]);
  });

  it("carries a session's own points onto its class option (schema 30 override)", () => {
    const withPoints = [
      {
        id: "sched", type: "schedule", show: true, sort_order: 1,
        content: {
          days: [{ id: "fri", label: "Friday", date: "2026-11-27" }],
          rooms: [{ id: "a", name: "Room A" }],
          sessions: [
            { id: "chore", dayId: "fri", roomId: "a", title: "Chore Challenge", start: "10:00", end: "11:00", points: 4 },
            { id: "class", dayId: "fri", roomId: "a", title: "Bachata", start: "12:00", end: "13:00" },
          ],
        },
      },
    ];
    const [roomA] = scoreRooms(withPoints, { timeZone: "Europe/Amsterdam", language: "en" });
    expect(roomA?.classes.map((c) => [c.sessionRef, c.points])).toEqual([["sched/chore", 4], ["sched/class", undefined]]);
  });

  it("splits a party into an arrival scan (start→+30) and a closing scan (end→+120) with distinct refs", () => {
    const withParty = [
      {
        id: "sched", type: "schedule", show: true, sort_order: 1,
        content: {
          days: [{ id: "fri", label: "Friday", date: "2026-11-27" }],
          rooms: [{ id: "a", name: "Hall" }],
          sessions: [
            { id: "pty", dayId: "fri", roomId: "a", title: "Night Party", start: "23:00", end: "03:00", points: 1, party: true },
          ],
        },
      },
    ];
    const [room] = scoreRooms(withParty, { timeZone: "Europe/Amsterdam", language: "en", partyLabels: { arrive: "Arrival", close: "Closing" } });
    const classes = room?.classes ?? [];
    expect(classes.map((c) => c.sessionRef)).toEqual(["sched/pty", "sched/pty:close"]);
    const [arrival, closing] = classes;
    if (!arrival || !closing) throw new Error("missing party scans");
    // Arrival anchored at the 23:00 start (22:00Z), window 0→+30; closing at the 03:00 end (02:00Z next day), 0→+120.
    expect(arrival).toMatchObject({ title: "Night Party · Arrival", points: 1, before: 0, after: 30, start: at("2026-11-27T22:00:00Z") });
    expect(closing).toMatchObject({ title: "Night Party · Closing", points: 1, before: 0, after: 120, start: at("2026-11-28T02:00:00Z") });
    expect(scoreWindow(arrival)).toEqual({ opens: at("2026-11-27T22:00:00Z"), closes: at("2026-11-27T22:30:00Z") });
    expect(scoreWindow(closing)).toEqual({ opens: at("2026-11-28T02:00:00Z"), closes: at("2026-11-28T04:00:00Z") });
    // No early scanning; the same person's arrival and closing scans are each open in turn.
    expect(openClass(classes, at("2026-11-27T21:50:00Z"))).toBeUndefined();
    expect(openClass(classes, at("2026-11-27T22:15:00Z"))?.sessionRef).toBe("sched/pty");
    expect(openClass(classes, at("2026-11-28T03:30:00Z"))?.sessionRef).toBe("sched/pty:close");
  });

  it("gives the party's closing scan its own points when closePoints is set", () => {
    const withParty = [
      {
        id: "sched", type: "schedule", show: true, sort_order: 1,
        content: {
          days: [{ id: "fri", label: "Friday", date: "2026-11-27" }],
          rooms: [{ id: "a", name: "Hall" }],
          sessions: [
            { id: "pty", dayId: "fri", roomId: "a", title: "Night Party", start: "23:00", end: "03:00", points: 1, party: true, closePoints: 2 },
          ],
        },
      },
    ];
    const [room] = scoreRooms(withParty, { timeZone: "Europe/Amsterdam", language: "en", partyLabels: { arrive: "Arrival", close: "Closing" } });
    const [arrival, closing] = room?.classes ?? [];
    // Arrival keeps the session's points; the closing scan uses closePoints.
    expect(arrival).toMatchObject({ sessionRef: "sched/pty", points: 1 });
    expect(closing).toMatchObject({ sessionRef: "sched/pty:close", points: 2 });
  });

  it("falls back to the arrival points for the closing scan when closePoints is unset or below 1", () => {
    const make = (closePoints: unknown) => [
      {
        id: "sched", type: "schedule", show: true, sort_order: 1,
        content: {
          days: [{ id: "fri", label: "Friday", date: "2026-11-27" }],
          rooms: [{ id: "a", name: "Hall" }],
          sessions: [
            { id: "pty", dayId: "fri", roomId: "a", title: "Night Party", start: "23:00", end: "03:00", points: 3, party: true, closePoints },
          ],
        },
      },
    ];
    for (const closePoints of [undefined, 0]) {
      const [room] = scoreRooms(make(closePoints), { timeZone: "Europe/Amsterdam", language: "en", partyLabels: { arrive: "Arrival", close: "Closing" } });
      const closing = room?.classes.find((c) => c.sessionRef === "sched/pty:close");
      expect(closing).toMatchObject({ points: 3 });
    }
  });

  it("has no rooms without a schedule section", () => {
    expect(scoreRooms(undefined, { timeZone: "UTC" })).toEqual([]);
    expect(scoreRooms([{ id: "x", type: "hero" }], { timeZone: "UTC" })).toEqual([]);
  });

  it("gives a room's class points from 20 minutes before it starts to 20 minutes after", () => {
    const [roomA, roomB] = scoreRooms(sections, { timeZone: "Europe/Amsterdam" });
    if (!roomA || !roomB) throw new Error("no rooms");
    // Salsa starts 09:30 UTC.
    expect(openClass(roomB.classes, at("2026-11-27T09:09:00Z"))).toBeUndefined();
    expect(openClass(roomB.classes, at("2026-11-27T09:10:00Z"))?.sessionRef).toBe("sched/s3");
    expect(openClass(roomB.classes, at("2026-11-27T09:50:00Z"))?.sessionRef).toBe("sched/s3");
    expect(openClass(roomB.classes, at("2026-11-27T09:51:00Z"))).toBeUndefined();
    expect(scoreWindow({ start: at("2026-11-27T09:30:00Z"), before: SCORE_WINDOW_MINUTES, after: SCORE_WINDOW_MINUTES })).toEqual({ opens: at("2026-11-27T09:10:00Z"), closes: at("2026-11-27T09:50:00Z") });
    // Back-to-back classes (09:00 and 10:00 UTC): each around its own start, nothing in between.
    expect(openClass(roomA.classes, at("2026-11-27T09:20:00Z"))?.sessionRef).toBe("sched/s1");
    expect(openClass(roomA.classes, at("2026-11-27T09:30:00Z"))).toBeUndefined();
    expect(openClass(roomA.classes, at("2026-11-27T09:40:00Z"))?.sessionRef).toBe("sched/s2");
    // The next class to open, also on another day.
    expect(nextClass(roomB.classes, at("2026-11-27T09:00:00Z"))?.sessionRef).toBe("sched/s3");
    expect(nextClass(roomB.classes, at("2026-11-27T09:51:00Z"))?.sessionRef).toBe("sched/sat1");
    expect(nextClass(roomB.classes, at("2026-11-29T09:00:00Z"))).toBeUndefined();
  });

  it("closes the same window the project checks (festival schema 22)", () => {
    const sql = readFileSync(path.resolve(import.meta.dirname, "../../../../supabase-app/migrations/0022_score_class_window.sql"), "utf8");
    expect(sql).toContain(`p_start - interval '${String(SCORE_WINDOW_MINUTES)} minutes'`);
    expect(sql).toContain(`p_start + interval '${String(SCORE_WINDOW_MINUTES)} minutes'`);
  });

  it("uses the festival's time zone, else the phone's", () => {
    expect(scoreTimeZone("Europe/Amsterdam")).toBe("Europe/Amsterdam");
    expect(scoreTimeZone("Nowhere/City")).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
    expect(scoreTimeZone(undefined)).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
  });
});
