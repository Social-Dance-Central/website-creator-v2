import { describe, expect, it } from "vitest";
import { ALL_ROOMS } from "@/lib/public/schedule";
import {
  SCHEDULE_PALETTE,
  newSession,
  nextPaletteColor,
  readScheduleContent,
  removeCategoryPatch,
  removeDayPatch,
  removeLevelPatch,
  removeTeamPatch,
  scheduleSections,
  sessionRowMeta,
  starterScheduleContent,
} from "../schedule-editing";
import type { Page, Section } from "@/types";

function counter() {
  let n = 0;
  return () => `id-${String(++n)}`;
}

const content = readScheduleContent({
  days: [{ id: "fri", label: "Friday" }, { id: "sat", label: "Saturday" }],
  rooms: [{ id: "r1", name: "Room 1" }],
  categories: [{ id: "ws", label: "Workshop", color: "#4B36A0" }],
  levels: [{ id: "open", label: "Open level" }],
  sessions: [
    { id: "a", dayId: "fri", title: "A", start: "10:00", end: "11:00", roomId: "r1", categoryId: "ws", levelId: "open" },
    { id: "b", dayId: "sat", title: "B", start: "12:00", roomId: ALL_ROOMS },
  ],
});

describe("schedule editing", () => {
  it("finds schedule sections in page order", () => {
    const page = {
      sections: [
        { id: "x", type: "about", sort_order: 0 },
        { id: "s2", type: "schedule", sort_order: 5 },
        { id: "s1", type: "schedule", sort_order: 2 },
      ] as Section[],
    } as Page;
    expect(scheduleSections(page).map((s) => s.id)).toEqual(["s1", "s2"]);
    expect(scheduleSections(null)).toEqual([]);
  });

  it("reads only record items", () => {
    expect(readScheduleContent({ days: ["x", null, { label: "Fri" }], rooms: "nope" })).toEqual({
      days: [{ label: "Fri" }],
      rooms: [],
      categories: [],
      levels: [],
      sessions: [],
      teams: [],
      artists: [],
    });
  });

  it("starts a schedule with a day, a room and the starter categories", () => {
    const starter = starterScheduleContent(counter());
    expect(starter.days).toEqual([{ id: "id-1", label: "Day 1", date: "" }]);
    expect(starter.rooms).toEqual([{ id: "id-2", name: "Room 1" }]);
    expect(starter.categories.map((c) => c.label)).toEqual(["Workshop", "Social", "Party"]);
    expect(starter.categories.map((c) => c.color)).toEqual(SCHEDULE_PALETTE.slice(0, 3));
    expect(starter.levels.map((l) => l.label)).toEqual(["Open level", "Intermediate", "Advanced"]);
    // Level colours continue the palette so no starter item shares a colour.
    expect(starter.levels.map((l) => l.color)).toEqual(SCHEDULE_PALETTE.slice(3, 6));
    expect(new Set([...starter.days, ...starter.rooms, ...starter.categories, ...starter.levels].map((i) => i.id)).size).toBe(8);
  });

  it("picks the next unused neutral colour", () => {
    expect(nextPaletteColor([])).toBe(SCHEDULE_PALETTE[0]);
    expect(nextPaletteColor([SCHEDULE_PALETTE[0]?.toLowerCase(), undefined])).toBe(SCHEDULE_PALETTE[1]);
    expect(nextPaletteColor(SCHEDULE_PALETTE)).toBe(SCHEDULE_PALETTE[0]);
  });

  it("adds a session in the day's next slot", () => {
    expect(newSession(content, "fri", () => "new")).toEqual({
      id: "new",
      dayId: "fri",
      title: "",
      artists: "",
      start: "11:00",
      end: "",
      roomId: "r1",
      categoryId: "ws",
    });
    expect(newSession(readScheduleContent({}), "fri", () => "n")).toMatchObject({ start: "", roomId: ALL_ROOMS, categoryId: "" });
  });

  it("deletes a day together with its sessions", () => {
    const patch = removeDayPatch(content, "fri");
    expect(patch.days.map((d) => d.id)).toEqual(["sat"]);
    expect(patch.sessions.map((s) => s.id)).toEqual(["b"]);
  });

  it("removes a team and unlinks its sessions", () => {
    const withTeam = readScheduleContent({
      teams: [{ id: "pir", name: "Piroufae" }],
      sessions: [{ id: "s", dayId: "fri", title: "S", teamId: "pir" }],
    });
    expect(removeTeamPatch(withTeam, "pir")).toEqual({
      teams: [],
      sessions: [{ id: "s", dayId: "fri", title: "S", teamId: "" }],
    });
    expect(sessionRowMeta({ id: "s", dayId: "fri", title: "S", start: "10:00", teamId: "pir" }, withTeam, "Main"))
      .toBe("10:00 · Main · Piroufae");
  });

  it("removes a category and unlinks its sessions", () => {
    const withCategory = {
      ...content,
      categories: [{ id: "ws", label: "Workshop" }, { id: "pt", label: "Party" }],
      sessions: [{ id: "a", dayId: "fri", title: "A", categoryId: "ws" }, { id: "b", dayId: "fri", title: "B", categoryId: "pt" }],
    } as typeof content;
    const patch = removeCategoryPatch(withCategory, "ws");
    expect(patch.categories.map((c) => c.id)).toEqual(["pt"]);
    expect(patch.sessions.map((s) => s.categoryId)).toEqual(["", "pt"]);
  });

  it("removes a level and unlinks its sessions", () => {
    const patch = removeLevelPatch(content, "open");
    expect(patch.levels).toEqual([]);
    expect(patch.sessions.map((s) => s.levelId)).toEqual(["", undefined]);
  });

  it("describes a session row", () => {
    expect(sessionRowMeta(content.sessions[0]!, content, "Main Room")).toBe("10:00-11:00 · Room 1 · Workshop · Open level");
    expect(sessionRowMeta(content.sessions[1]!, content, "Main Room")).toBe("12:00 · Main Room");
    expect(sessionRowMeta({ ...content.sessions[1]!, timeLabel: "After shows" }, content, "Hall")).toBe("After shows · Hall");
  });
});
