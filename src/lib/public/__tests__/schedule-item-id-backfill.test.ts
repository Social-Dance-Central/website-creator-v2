// @vitest-environment node
/**
 * ARCH-SCHED-8: the first collab hydration (`normalizePageForYDoc`, run by the collab
 * server when it activates a page's room) backfills ids on id-less list items. Schedule
 * lists must get the SAME positional id the published app and the reminder plan already
 * use (`session-3`, `day-0`, …), so a publish after that load keeps every visitor's
 * bookmark and reminder key, and every session's day/room reference. Imports into an
 * already-live doc are covered by `src/store/__tests__/schedule-import-ids.test.ts`.
 */
import { describe, expect, it } from "vitest";
import { normalizePageForYDoc } from "@shared/page-normalization";
import { buildReminderPlan } from "@shared/reminder-plan";
import { pageToYDoc, yDocToPage } from "@shared/page-ydoc";
import { toSchedule, toSessionListItems, type ScheduleContentInput } from "../schedule";

const SECTION = "4c1f2a7e-0b4e-4b52-9d1a-2f6c8e3d5a10";

/** Schedule content as an import (or hand-made JSON) publishes it: no item ids at all. */
const ID_LESS = {
  days: [{ label: "Friday", date: "2026-07-10" }, { label: "Saturday", date: "2026-07-11" }],
  rooms: [{ name: "Hall A" }, { id: "  ", name: "Blank id room" }, { id: "kept", name: "Kept" }],
  categories: [{ label: "Workshop" }],
  levels: [{ label: "Open" }],
  teams: [{ name: "Reds" }],
  artists: [{ name: "Ana", photo: "https://img.example/ana.jpg" }],
  sessions: [
    { dayId: "day-0", roomId: "room-0", categoryId: "category-0", title: "Opening", start: "18:00" },
    { dayId: "day-0", roomId: "room-1", title: "Second", start: "19:00" },
    { id: "explicit", dayId: "day-1", roomId: "kept", title: "Explicit", start: "20:00" },
    { id: "", dayId: "day-1", roomId: "all", title: "Blank id", start: "24:30" },
  ],
};

function pageWith(content: Record<string, unknown>, extra: Record<string, unknown>[] = []) {
  return {
    title: "Fest",
    app_name: "Fest",
    app_mode: true,
    app_notifications: true,
    app_timezone: "Europe/Madrid",
    default_language: "en",
    sections: [
      { id: SECTION, type: "schedule", label: "Schedule", show: true, sort_order: 0, layout: "full-width", content },
      ...extra,
    ],
  };
}

type Rec = Record<string, unknown>;
const sectionContent = (page: Rec, index = 0) =>
  ((page.sections as Rec[])[index] as { content: Rec }).content;
const ids = (list: unknown) => (list as { id?: unknown }[]).map((item) => item.id);

describe("schedule item id backfill on editor load (ARCH-SCHED-8)", () => {
  it("stores exactly the ids the app already shows", () => {
    const before = toSchedule(ID_LESS as ScheduleContentInput, "en");
    const stored = sectionContent(normalizePageForYDoc(pageWith(ID_LESS)));

    expect(ids(stored.days)).toEqual(before.days.map((d) => d.id));
    expect(ids(stored.rooms)).toEqual(before.rooms.map((r) => r.id));
    expect(ids(stored.categories)).toEqual(before.categories.map((c) => c.id));
    expect(ids(stored.levels)).toEqual(before.levels.map((l) => l.id));
    expect(ids(stored.teams)).toEqual(before.teams.map((t) => t.id));
    expect(ids(stored.artists)).toEqual(before.artists.map((a) => a.id));
    expect(ids(stored.sessions)).toEqual(before.sessions.map((s) => s.id));
    expect(ids(stored.sessions)).toEqual(["session-0", "session-1", "explicit", "session-3"]);
    expect(ids(stored.rooms)).toEqual(["room-0", "room-1", "kept"]);

    // The app reads the stored content exactly as it read the id-less one.
    expect(toSchedule(stored as ScheduleContentInput, "en")).toEqual(before);
  });

  it("keeps every reminder key (the bookmark keys) through the load and the Y.Doc round trip", () => {
    const keys = (page: Rec) => buildReminderPlan(page, { backendOk: true, pushKeyOk: true }).sessions.map((s) => s.key);
    const published = pageWith(ID_LESS);
    const reloaded = yDocToPage(pageToYDoc(normalizePageForYDoc(published)));
    expect(keys(published)).toHaveLength(4);
    expect(keys(reloaded)).toEqual(keys(published));
    // A second load is a no-op: the ids are stable from then on.
    expect(normalizePageForYDoc(reloaded)).toBe(reloaded);
  });

  it("gives session-list entries the app's positional ids and keeps random ids for other lists", () => {
    const entries = [{ kind: "heading", text: "Battles" }, { kind: "session", sessionId: "session-0" }];
    const page = normalizePageForYDoc(pageWith(ID_LESS, [
      { id: "list", type: "session_list", label: "List", show: true, sort_order: 1, layout: "full-width", content: { entries } },
      { id: "hl", type: "highlights", label: "Hl", show: true, sort_order: 2, layout: "full-width", content: { items: [{ text: "one" }] } },
    ]));
    expect(ids(sectionContent(page, 1).entries)).toEqual(toSessionListItems(entries).map((e) => e.id));
    const [highlightId] = ids(sectionContent(page, 2).items);
    expect(highlightId).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("stores padded ids and session references trimmed, as the app reads them (ARCH-SCHED-4)", () => {
    const padded = {
      days: [{ id: " fri ", label: "Friday", date: "2026-07-10" }],
      rooms: [{ id: " r1 ", name: "Hall A" }],
      teams: [{ id: " reds ", name: "Reds" }],
      sessions: [{ id: " s1 ", dayId: " fri ", roomId: " r1 ", teamId: " reds ", title: "A", start: "18:00" }],
    };
    const app = toSchedule(padded as ScheduleContentInput, "en");
    // The app resolves the padded references (it used to drop them: all rooms, no team).
    expect(app.sessions[0]).toMatchObject({ id: "s1", dayId: "fri", roomId: "r1", teamId: "reds" });

    const stored = sectionContent(normalizePageForYDoc(pageWith(padded)));
    expect(ids(stored.days)).toEqual(["fri"]);
    expect(ids(stored.rooms)).toEqual(["r1"]);
    expect(stored.sessions).toEqual([expect.objectContaining({ id: "s1", dayId: "fri", roomId: "r1", teamId: "reds" })]);
    expect(toSchedule(stored as ScheduleContentInput, "en")).toEqual(app);
  });

  it("never stores a duplicate id, so the Y.Doc keeps id-based list merging (ARCH-SCHED-4)", () => {
    const clash = {
      days: [{ label: "Friday", date: "2026-07-10" }],
      sessions: [
        { id: "session-1", dayId: "day-0", title: "Stored", start: "18:00" },
        { dayId: "day-0", title: "Id-less", start: "19:00" },
      ],
    };
    const published = pageWith(clash);
    const stored = sectionContent(normalizePageForYDoc(published));
    expect(ids(stored.sessions)).toEqual(["session-1", "session-1-2"]);
    // The app and the reminder plan read the same two distinct ids from the id-less content.
    expect(toSchedule(clash as ScheduleContentInput, "en").sessions.map((s) => s.id)).toEqual(["session-1", "session-1-2"]);
    const keys = buildReminderPlan(published, { backendOk: true, pushKeyOk: true }).sessions.map((s) => s.key);
    expect(keys).toEqual([`${SECTION}/session-1`, `${SECTION}/session-1-2`]);
    // Unique ids → the list round-trips through the Y.Doc as an id-keyed list.
    const reloaded = yDocToPage(pageToYDoc(normalizePageForYDoc(published)));
    expect(ids(sectionContent(reloaded).sessions)).toEqual(["session-1", "session-1-2"]);
  });

  it("uses the same positional ids inside locale overrides", () => {
    const page = normalizePageForYDoc({
      ...pageWith(ID_LESS),
      translations: { es: { sections: { [SECTION]: { content: { sessions: [{ title: "Apertura" }, { title: "Segunda" }] } } } } },
    });
    const es = (page.translations as { es: { sections: Record<string, { content: Rec }> } }).es.sections[SECTION];
    expect(ids(es?.content.sessions)).toEqual(["session-0", "session-1"]);
  });
});
