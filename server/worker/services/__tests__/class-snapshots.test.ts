// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { withClassSnapshots } from "../class-snapshots.js";

const NOW = new Date("2026-12-13T23:30:00Z"); // Sunday in UTC, already Monday the 14th in Amsterdam

const section = (content: Record<string, unknown>, over: Record<string, unknown> = {}) =>
  ({ id: "s", type: "class_schedule", show: true, content, ...over });

const schedule = {
  calendarEntries: [{
    calendarEntryId: 1, formattedTitle: "Salsa", description: "word ".repeat(200), startDateTime: "15-12-2026 19:00",
    endDateTime: "15-12-2026 20:00", calendarEntryStatus: "ONLINE", calendarEntryType: "COURSE",
  }],
};

function stubBueno(answer: () => Response) {
  const mock = vi.fn((url: string) =>
    Promise.resolve(url.includes("/schedule?") ? answer() : Response.json({ school: { timeZone: "Europe/Amsterdam" } })));
  vi.stubGlobal("fetch", mock);
  return mock;
}

afterEach(() => { vi.unstubAllGlobals(); });

describe("withClassSnapshots", () => {
  it("bakes two weeks from the school's own Monday, with short descriptions, without touching the input", async () => {
    const fetchMock = stubBueno(() => Response.json(schedule));
    const page = { sections: [section({ class_source: "bueno", bueno_school_id: "999" })] };
    const out = await withClassSnapshots(page, NOW);
    const [baked] = out.sections as { content: { class_snapshot: { from: string; to: string; timeZone: string; classes: { description: string }[] } } }[];
    expect(baked?.content.class_snapshot).toMatchObject({ schoolId: "999", from: "2026-12-14", to: "2026-12-27", timeZone: "Europe/Amsterdam" });
    const description = baked?.content.class_snapshot.classes[0]?.description ?? "";
    expect(description.length).toBeLessThanOrEqual(301);
    expect(description.endsWith("…")).toBe(true);
    expect(page.sections[0]?.content).not.toHaveProperty("class_snapshot");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("publishes without a snapshot when Bueno fails", async () => {
    stubBueno(() => new Response("{}", { status: 500 }));
    const page = { sections: [section({ class_source: "bueno", bueno_school_id: "999" })] };
    await expect(withClassSnapshots(page, NOW)).resolves.toEqual(page);
  });

  it("never publishes a snapshot that was already stored", async () => {
    stubBueno(() => new Response("{}", { status: 500 }));
    const page = { sections: [section({ class_source: "bueno", bueno_school_id: "999", class_snapshot: { classes: [null] } })] };
    const out = await withClassSnapshots(page, NOW);
    expect((out.sections as { content: object }[])[0]?.content).not.toHaveProperty("class_snapshot");
  });

  it("asks nothing for typed classes, hidden sections, unreadable links or other types", async () => {
    const fetchMock = stubBueno(() => Response.json(schedule));
    const page = {
      sections: [
        section({ class_source: "manual", bueno_school_id: "999" }),
        section({ class_source: "bueno", bueno_school_id: "999" }, { show: false }),
        section({ class_source: "bueno", bueno_school_id: "https://example.com/school/999" }),
        section({ class_source: "bueno", bueno_school_id: "999" }, { type: "about" }),
      ],
    };
    expect(await withClassSnapshots(page, NOW)).toEqual(page);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
