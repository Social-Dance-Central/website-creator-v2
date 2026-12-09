import { describe, expect, it } from "vitest";
import { readBuenoSchedule } from "@shared/bueno-classes";
import { fakeBuenoFeed } from "@/dev/fixtures/class-schedule-demo";
import { buildClassListSchema } from "@/lib/public/class-schedule-schema";
import { classParamPrefix, facetOptions, filterClasses, groupByDay, readClassSnapshot, readFilterParams, readManualClasses, writeFilterParams } from "@/lib/public/class-schedule";
import { buildSchemaOrgSchemas } from "@/lib/public/schema-org";
import type { Page, Section } from "@/types";

const MONDAY = "2026-12-07";
const bueno = readBuenoSchedule(fakeBuenoFeed(MONDAY), "999");
const section = (content: Record<string, unknown>, show = true) =>
  ({ id: "c", type: "class_schedule", label: "Classes", show, sort_order: 0, content }) as unknown as Section;
const snapshot = { schoolId: "999", from: MONDAY, to: "2026-12-20", timeZone: "Europe/Amsterdam", classes: bueno };

describe("readManualClasses", () => {
  it("skips rows without a name, a start or a real weekday, and orders the rest by day and time", () => {
    const rows = [
      { id: "b", weekday: 2, start: "20:00", title: "Late" },
      { id: "a", weekday: 2, start: "9:30", title: "Early", teachers: "Ana & Leo, Kim" },
      { id: "m", start: "19:00", title: "No day means Monday" },
      { id: "x", weekday: 9, start: "19:00", title: "Bad day" },
      { id: "y", weekday: 1, title: "No time" },
      { id: "z", weekday: 1, start: "19:00" },
      "junk",
    ];
    const items = readManualClasses(rows);
    expect(items.map((c) => c.id)).toEqual(["m", "a", "b"]);
    expect(items[1]).toMatchObject({ start: "09:30", teachers: ["Ana", "Leo", "Kim"] });
    expect(readManualClasses("junk")).toEqual([]);
  });

  it("keeps web booking links only", () => {
    const url = (value: string) => readManualClasses([{ start: "19:00", title: "T", url: value }])[0]?.url;
    expect(url("example.com/book")).toBe("https://example.com/book");
    expect(url("javascript:alert(1)")).toBe("");
  });
});

describe("filters", () => {
  it("offers each value once, levels in the school's order, and keeps an absent active choice", () => {
    expect(facetOptions(bueno, "level", undefined)).toEqual(["Beginners", "Improvers", "Intermediate"]);
    expect(facetOptions(bueno, "teacher", "Someone Else")).toContain("Someone Else");
    expect(facetOptions(bueno, "day", undefined)).toEqual(["1", "2", "3", "4", "5"]);
  });

  it("combines filters", () => {
    expect(filterClasses(bueno, { style: "Bachata", teacher: "Kim Sample" }).map((c) => c.weekday)).toEqual([1, 2]);
    expect(groupByDay(filterClasses(bueno, { day: "3" })).map((d) => d.date)).toEqual(["2026-12-09"]);
  });

  it("round-trips through the address and leaves other parameters alone", () => {
    const search = writeFilterParams("?utm=x&day=2", { level: "Open level & up" }, "2026-12-14");
    expect(new URLSearchParams(search).get("utm")).toBe("x");
    expect(new URLSearchParams(search).get("week")).toBe("2026-12-14");
    expect(readFilterParams(search)).toEqual({ level: "Open level & up" });
    expect(readFilterParams("?day=8")).toEqual({});
    expect(writeFilterParams("?level=A&week=2026-12-14", {}, null)).toBe("");
  });
});

it("gives each timetable of a page its own names in the address", () => {
  const sections = [{ id: "x", type: "about" }, { id: "a", type: "class_schedule" }, { id: "b", type: "class_schedule" }];
  expect(classParamPrefix(sections, "a")).toBe("");
  expect(classParamPrefix(sections, "b")).toBe("2.");
  expect(classParamPrefix(undefined, "a")).toBe("");
  const search = writeFilterParams("?level=A&week=2026-12-14", { level: "B" }, null, "2.");
  expect(readFilterParams(search)).toEqual({ level: "A" });
  expect(readFilterParams(search, "2.")).toEqual({ level: "B" });
  expect(new URLSearchParams(search).get("week")).toBe("2026-12-14");
});

it("readClassSnapshot drops malformed classes and refuses a malformed envelope", () => {
  expect(readClassSnapshot({ ...snapshot, timeZone: 5, classes: [null, { id: "1" }, bueno[0]] }, "999"))
    .toEqual({ ...snapshot, timeZone: "", classes: [bueno[0]] });
  expect(readClassSnapshot({ ...snapshot, from: "soon" }, "999")).toBeNull();
  expect(readClassSnapshot(snapshot, "5")).toBeNull();
});

describe("class JSON-LD", () => {
  const items = (schema: Record<string, unknown> | null) =>
    ((schema?.itemListElement ?? []) as { item: Record<string, unknown> }[]).map((i) => i.item);

  it("describes baked Bueno classes as dated events with the school's UTC offset", () => {
    const list = items(buildClassListSchema([section({ class_source: "bueno", bueno_school_id: "999", class_snapshot: snapshot })], "Demo School"));
    expect(list).toHaveLength(6);
    expect(list[0]).toMatchObject({
      "@type": "DanceEvent",
      name: "Salsa Beginners",
      startDate: "2026-12-07T19:00+01:00",
      endDate: "2026-12-07T20:00+01:00",
      eventStatus: "https://schema.org/EventScheduled",
      location: { "@type": "Place", name: "Studio North, Blue room", address: { streetAddress: "1 Example Quay", addressLocality: "Sampletown" } },
      organizer: { name: "Demo School" },
    });
    expect(list.filter((e) => e.eventStatus === "https://schema.org/EventCancelled")).toHaveLength(1);
  });

  it("uses the summer offset in summer", () => {
    const summer = { ...snapshot, classes: readBuenoSchedule(fakeBuenoFeed("2026-07-06"), "999") };
    const [first] = items(buildClassListSchema([section({ class_source: "bueno", bueno_school_id: "999", class_snapshot: summer })], ""));
    expect(first?.startDate).toBe("2026-07-06T19:00+02:00");
    expect(first).not.toHaveProperty("organizer");
  });

  it("describes typed classes as courses that repeat weekly", () => {
    const [course] = items(buildClassListSchema([section({ classes: [{ id: "a", weekday: 2, start: "19:00", end: "20:00", title: "Salsa 1" }] })], "Demo School"));
    expect(course).toMatchObject({
      "@type": "Course",
      provider: { name: "Demo School" },
      hasCourseInstance: { courseSchedule: { repeatFrequency: "P1W", byDay: "https://schema.org/Tuesday", startTime: "19:00", endTime: "20:00" } },
    });
  });

  it("emits nothing for a hidden section, another school's snapshot or no classes, and joins the route's head", () => {
    const own = { class_source: "bueno", bueno_school_id: "999", class_snapshot: snapshot };
    expect(buildClassListSchema([section(own, false)], "")).toBeNull();
    expect(buildClassListSchema([section({ ...own, bueno_school_id: "5" })], "")).toBeNull();
    expect(buildClassListSchema([section({})], "")).toBeNull();
    const page = { id: "p", title: "Demo", sections: [] } as unknown as Page;
    expect(buildSchemaOrgSchemas({ page, sections: [section(own)] }).map((s) => s["@type"])).toEqual(["WebSite", "ItemList"]);
    expect(buildSchemaOrgSchemas({ page, sections: [] }).map((s) => s["@type"])).toEqual(["WebSite"]);
  });
});
