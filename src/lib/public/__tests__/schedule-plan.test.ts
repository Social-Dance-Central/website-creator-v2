import { describe, expect, it } from "vitest";
import { ALL_ROOMS, toSchedule } from "../schedule";
import { categoryColour, planScheduleDay, showPlace, type ScheduleDayPlan, type ScheduleDayPlanOptions } from "../schedule-plan";
import { FESTIVAL_SCHEDULE_CONTENT } from "@/test/fixtures/festival-schedule";

const APP: ScheduleDayPlanOptions = { primaryColour: "var(--primary)" };
const POSTER: ScheduleDayPlanOptions = { primaryColour: "#0a84ff", categoryColour: () => undefined };

const festival = toSchedule(FESTIVAL_SCHEDULE_CONTENT);

interface RawSession { id: string; start?: string; end?: string; timeLabel?: string; roomId?: string; categoryId?: string; track?: string }

function day(sessions: RawSession[], rooms = 2) {
  return toSchedule({
    days: [{ id: "d", label: "Day" }],
    rooms: Array.from({ length: rooms }, (_, i) => ({ id: `r${String(i + 1)}`, name: `Room ${String(i + 1)}` })),
    categories: [{ id: "ws", label: "Workshop", color: "#4B36A0" }, { id: "plain", label: "Plain" }],
    sessions: sessions.map((s) => ({ dayId: "d", title: s.id, roomId: "r1", ...s })),
  });
}

/** Rows as session ids in room order, grouped by block. */
const shape = (plan: ScheduleDayPlan) => plan.blocks.map((b) => b.rows.map((r) => r.cells.map((c) => c.session.id)));

describe("planScheduleDay: the grid shared by the app and the poster", () => {
  it("chains Bachata Beyond's staggered rooms into one block: rises, offsets, start labels, own times", () => {
    const plan = planScheduleDay(festival, "fri", APP);
    expect(shape(plan)[0]).toEqual([["dance", "boost"], ["touch", "move"]]);
    const [block] = plan.blocks;
    if (!block) throw new Error("block");
    expect(block.time).toBe("18:00-20:45");
    expect(block.single).toBe(false);
    expect(block.columns).toEqual([1, 2]);
    const [first, second] = block.rows;
    expect(first?.riseMinutes).toBe(0);
    expect(first?.chained).toBe(false);
    expect(second?.riseMinutes).toBe(15);
    expect(second?.chained).toBe(true);
    expect(block.rows.every((r) => r.misaligned)).toBe(true);
    // Room order: room 1 (Add Dance, 30 min in) left, room 2 (Boost) right.
    expect(first?.cells.map((c) => [c.slot, c.offsetMinutes, c.endGapMinutes, c.startLabel])).toEqual([
      [0, 30, 0, "18:30"],
      [1, 0, 30, undefined],
    ]);
    expect(second?.cells.map((c) => c.startLabel)).toEqual(["19:45", "19:15"]);
  });

  it("decides the place once for both renderers: own location always, the room only on a multi-column day, never for all-rooms (ARCH-SCHED-6)", () => {
    expect(showPlace({ roomId: "r1" }, 2)).toBe(true);
    expect(showPlace({ roomId: "r1" }, 1)).toBe(false);
    expect(showPlace({ roomId: ALL_ROOMS }, 3)).toBe(false);
    expect(showPlace({ roomId: "r1", location: "Courtyard" }, 1)).toBe(true);
    expect(showPlace({ roomId: ALL_ROOMS, location: "Courtyard" }, 1)).toBe(true);
    const schedule = day([
      { id: "a", start: "10:00", end: "11:00", roomId: "r1" },
      { id: "lunch", start: "12:00", roomId: ALL_ROOMS },
    ]);
    // A lone-room day prints no room; once a second room column is used, the room cards do.
    const single = planScheduleDay(schedule, "d", APP);
    expect(single.blocks.flatMap((b) => b.rows.flatMap((r) => r.cells.map((c) => [c.session.id, c.showPlace])))).toEqual([["a", false], ["lunch", false]]);
    const multi = planScheduleDay(day([
      { id: "a", start: "10:00", end: "11:00", roomId: "r1" },
      { id: "b", start: "10:00", end: "11:00", roomId: "r2" },
      { id: "lunch", start: "12:00", roomId: ALL_ROOMS },
    ]), "d", POSTER);
    expect(multi.blocks.flatMap((b) => b.rows.flatMap((r) => r.cells.map((c) => [c.session.id, c.showPlace])))).toEqual([["a", true], ["b", true], ["lunch", false]]);
  });

  it("caps the end gap at 60 minutes", () => {
    const plan = planScheduleDay(festival, "sat", APP);
    const row = plan.blocks[0]?.rows[0];
    expect(row?.cells.map((c) => [c.session.id, c.endGapMinutes])).toEqual([
      ["s1", 0], ["s2", 60], ["s3", 60], ["s4", 60], ["s5", 60],
    ]);
  });

  it("lays five parallel rooms out on five columns", () => {
    const plan = planScheduleDay(festival, "sat", APP);
    expect(plan.columnCount).toBe(5);
    expect(plan.blocks[0]?.columns).toEqual([1, 2, 3, 4, 5]);
    expect(plan.blocks[0]?.rows[0]?.cells.map((c) => c.slot)).toEqual([0, 1, 2, 3, 4]);
    // 10:20 is 20 min into the row: offset, and its own start label.
    expect(plan.blocks[0]?.rows[0]?.cells[2]).toMatchObject({ offsetMinutes: 20, startLabel: "10:20" });
  });

  it("treats an end at or before its start as no end gap, and never rises a row on it", () => {
    const plan = planScheduleDay(day([
      { id: "a", start: "14:00", end: "13:30", roomId: "r1" },
      { id: "b", start: "14:00", end: "14:00", roomId: "r2" },
      { id: "c", start: "14:15", end: "15:00", roomId: "r1" },
    ]), "d", APP);
    expect(shape(plan)).toEqual([[["a", "b"]], [["c"]]]);
    const [first, second] = plan.blocks;
    expect(first?.rows[0]?.cells.map((c) => c.endGapMinutes)).toEqual([30, 0]);
    expect(first?.single).toBe(true);
    expect(second?.rows[0]?.riseMinutes).toBe(0);
  });

  it("puts the same time label in different rooms side by side in one row", () => {
    const plan = planScheduleDay(day([
      { id: "x", start: "21:00", end: "22:00", roomId: "r1" },
      { id: "meet1", timeLabel: "After class", roomId: "r1" },
      { id: "meet2", timeLabel: "After class", roomId: "r2" },
    ]), "d", APP);
    expect(shape(plan)).toEqual([[["x"]], [["meet1", "meet2"]]]);
    const block = plan.blocks[1];
    expect(block?.time).toBe("After class");
    expect(block?.single).toBe(true);
    expect(block?.rows[0]?.cells.every((c) => c.startLabel === undefined && c.offsetMinutes === 0)).toBe(true);
  });

  it("keeps the night after midnight, and an end past the 06:00 rollover as a plain early end", () => {
    const plan = planScheduleDay(festival, "fri", APP);
    const order = plan.sessions.map((s) => s.id);
    expect(order.indexOf("after")).toBeGreaterThan(order.indexOf("party"));
    const after = plan.blocks.at(-1);
    expect(after?.rows[0]?.cells[0]?.session.id).toBe("after");
    expect(after?.columns).toEqual([0]);
    // 07:00 sorts as 07:00 (before the 00:30 start): no negative gaps, no rise.
    expect(after?.rows[0]?.cells[0]).toMatchObject({ offsetMinutes: 0, endGapMinutes: 0 });
    expect(after?.time).toBe("00:30-07:00");
  });

  it("reads each column's track header from any row of the block, only where a track block starts", () => {
    expect(planScheduleDay(festival, "sun", APP).blocks[0]?.tracks).toEqual(["Advanced", "Sensual"]);
    // The same plan for every renderer: the poster no longer reads the first row only.
    expect(planScheduleDay(festival, "sun", POSTER).blocks[0]?.tracks).toEqual(["Advanced", "Sensual"]);
    // Only where a track block starts: the next track block right after it gets none.
    const fri = planScheduleDay(festival, "fri", APP);
    expect(fri.blocks[0]?.tracks).toEqual(["Musicality", "Partnerwork"]);
    expect(fri.blocks.slice(1).every((b) => b.tracks === undefined)).toBe(true);
  });

  it("draws the track headers again where the tracks or the columns change between consecutive track blocks", () => {
    const plan = planScheduleDay(day([
      { id: "a", start: "10:00", end: "11:00", roomId: "r1", track: "Bachata" },
      { id: "b", start: "10:00", end: "11:00", roomId: "r2", track: "Kizomba" },
      // Same tracks on the same columns: the headers above still apply.
      { id: "c", start: "11:00", end: "12:00", roomId: "r1", track: "Bachata" },
      { id: "d", start: "11:00", end: "12:00", roomId: "r2", track: "Kizomba" },
      // Other tracks on three columns: new headers, column 3 included.
      { id: "e", start: "12:00", end: "13:00", roomId: "r1", track: "Competition" },
      { id: "f", start: "12:00", end: "13:00", roomId: "r2", track: "Zouk" },
      { id: "g", start: "12:00", end: "13:00", roomId: "r3", track: "Salsa" },
      // Same labels, but on two columns only: the header bar changes shape, so it is drawn again.
      { id: "h", start: "13:00", end: "14:00", roomId: "r1", track: "Competition" },
      { id: "i", start: "13:00", end: "14:00", roomId: "r2", track: "Zouk" },
    ], 3), "d", APP);
    expect(plan.blocks.map((b) => b.tracks)).toEqual([
      ["Bachata", "Kizomba"],
      undefined,
      ["Competition", "Zouk", "Salsa"],
      ["Competition", "Zouk"],
    ]);
  });

  it("colours cells by category, else the site's primary colour", () => {
    const plan = planScheduleDay(day([
      { id: "a", start: "10:00", categoryId: "ws" },
      { id: "b", start: "11:00", categoryId: "plain" },
      { id: "c", start: "12:00" },
    ]), "d", APP);
    expect(plan.blocks.map((b) => b.rows[0]?.cells[0]?.colour)).toEqual(["#4B36A0", "var(--primary)", "var(--primary)"]);
    const poster = planScheduleDay(day([{ id: "a", start: "10:00", categoryId: "ws" }]), "d", POSTER);
    expect(poster.blocks[0]?.rows[0]?.cells[0]?.colour).toBe("#0a84ff");
    expect(categoryColour(undefined, APP)).toBe("var(--primary)");
  });

  it("applies the visitor's filters before grouping", () => {
    const plan = planScheduleDay(festival, "fri", { ...APP, filters: { levelId: "open" } });
    expect(plan.sessions.map((s) => s.id)).toEqual(["boost", "touch"]);
    expect(plan.columnCount).toBe(2);
  });

  it("'rows' grid: one row per start on fixed room columns, never misaligned", () => {
    const plan = planScheduleDay(festival, "fri", { ...POSTER, grid: "rows", minColumns: 3 });
    expect(shape(plan).slice(0, 4)).toEqual([[["boost"]], [["dance"]], [["move"]], [["touch"]]]);
    expect(plan.blocks[0]?.columns).toEqual([1, 2, 3]);
    expect(plan.blocks[0]?.rows[0]?.cells[0]?.slot).toBe(1);
    const show = plan.blocks.find((b) => b.rows[0]?.cells[0]?.session.roomId === ALL_ROOMS);
    expect(show?.columns).toEqual([0]);
    expect(plan.blocks.every((b) => b.single && b.rows.every((r) => !r.misaligned && r.riseMinutes === 0))).toBe(true);
    expect(plan.blocks.flatMap((b) => b.rows[0]?.cells ?? []).every((c) => c.offsetMinutes === 0 && c.endGapMinutes === 0)).toBe(true);
  });

  it("plans an unknown day as empty", () => {
    expect(planScheduleDay(festival, "nope", APP)).toEqual({ sessions: [], columnCount: 1, blocks: [] });
  });
});
