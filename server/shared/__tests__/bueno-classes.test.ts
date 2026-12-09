// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchBuenoClasses, fetchBuenoTimeZone, mondayOf, parseBuenoSchoolId, readBuenoSchedule } from "../bueno-classes.js";

/** One entry in the feed's shape (invented school). */
const entry = (over: Record<string, unknown> = {}) => ({
  calendarEntryId: 11,
  formattedTitle: "Salsa  Beginners",
  description: "Line one\n\nLine two",
  startDateTime: "08-12-2026 19:10",
  endDateTime: "08-12-2026 20:20",
  calendarEntryType: "COURSE",
  calendarEntryStatus: "ONLINE",
  totalRegistrations: 12,
  location: { address: "1 Example Quay", city: "Sampletown", locationName: "Studio North" },
  room: { title: "Blue room" },
  genre: { genre: "Salsa" },
  level: { level: "Beginners", orderIndex: 2 },
  employees: [{ employeeId: 5, firstName: "Ana", lastName: "Ejemplo", gender: "X" }],
  ...over,
});

afterEach(() => { vi.unstubAllGlobals(); });

describe("parseBuenoSchoolId", () => {
  it.each([
    ["999", "999"],
    [" 999 ", "999"],
    ["https://www.bueno.nu/webshop/school/999/schedule", "999"],
    ["bueno.nu/webshop/school/999/schedule-detail/1000001?x=1", "999"],
    ["https://evil.example/webshop/school/999/schedule", null],
    ["https://www.bueno.nu/", null],
    ["", null],
    [undefined, null],
    ["999/../../x", null],
  ])("%s -> %s", (input, id) => { expect(parseBuenoSchoolId(input)).toBe(id); });
});

describe("readBuenoSchedule", () => {
  it("keeps the public timetable facts and nothing else", () => {
    const [item] = readBuenoSchedule({ calendarEntries: [entry()] }, "999");
    expect(item).toEqual({
      id: "11", date: "2026-12-08", weekday: 2, start: "19:10", end: "20:20", title: "Salsa Beginners",
      style: "Salsa", level: "Beginners", levelOrder: 2, type: "COURSE", teachers: ["Ana Ejemplo"],
      venue: "Studio North", address: "1 Example Quay", city: "Sampletown", room: "Blue room",
      description: "Line one\n\nLine two", url: "https://www.bueno.nu/webshop/school/999/schedule-detail/11",
    });
  });

  it("drops rows it cannot read, hidden classes and repeats; marks cancelled ones; sorts", () => {
    const items = readBuenoSchedule({
      calendarEntries: [
        entry({ calendarEntryId: 3, startDateTime: "09-12-2026 18:00" }),
        entry({ calendarEntryId: 1 }), entry({ calendarEntryId: 1 }),
        entry({ calendarEntryId: 2, calendarEntryStatus: "CANCELLED", startDateTime: "08-12-2026 18:00" }),
        entry({ calendarEntryId: 4, calendarEntryStatus: "CONCEPT" }),
        entry({ calendarEntryId: 5, calendarEntryStatus: "OFFLINE" }),
        entry({ calendarEntryId: 6, startDateTime: "31-02-2026 18:00" }),
        entry({ calendarEntryId: "7/../x" }),
        null,
      ],
    }, "999");
    expect(items.map((c) => [c.id, c.cancelled ?? false])).toEqual([["2", true], ["1", false], ["3", false]]);
  });

  it("survives missing nested objects and refuses an answer that is not a schedule", () => {
    const [item] = readBuenoSchedule({ calendarEntries: [entry({ location: null, room: null, level: null, genre: null, employees: null })] }, "999");
    expect(item).toMatchObject({ venue: "", room: "", level: "", style: "", teachers: [] });
    expect(() => readBuenoSchedule({ message: "Unable to find School" }, "999")).toThrow();
  });
});

it("treats an answer whose every row is unreadable as a failure, but not an empty or hidden week", () => {
  expect(() => readBuenoSchedule({ calendarEntries: [entry({ calendarEntryId: "11" }), null] }, "999")).toThrow();
  expect(readBuenoSchedule({ calendarEntries: [] }, "999")).toEqual([]);
  expect(readBuenoSchedule({ calendarEntries: [entry({ calendarEntryStatus: "OFFLINE" })] }, "999")).toEqual([]);
});

describe("fetching", () => {
  it("asks for the range in Bueno's date format, without credentials", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ calendarEntries: [entry()] }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(fetchBuenoClasses("999", "2026-12-07", "2026-12-13")).resolves.toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.bueno.nu/webshop/school/999/schedule?calendarEntryId=0&startDateTime=07-12-2026&endDateTime=13-12-2026",
      expect.objectContaining({ credentials: "omit", redirect: "error" }),
    );
  });

  it("fails on an error status, and ignores a time zone that is not one", async () => {
    vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValue(new Response("{}", { status: 400 })));
    await expect(fetchBuenoClasses("999", "2026-12-07", "2026-12-13")).rejects.toThrow("400");
    vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValue(Response.json({ school: { timeZone: "Mars/Base" } })));
    await expect(fetchBuenoTimeZone("999")).resolves.toBe("");
  });
});

it("mondayOf finds the Monday, Sunday included and across a year end", () => {
  expect(mondayOf("2026-12-13")).toBe("2026-12-07");
  expect(mondayOf("2026-12-07")).toBe("2026-12-07");
  expect(mondayOf("2027-01-01")).toBe("2026-12-28");
});
