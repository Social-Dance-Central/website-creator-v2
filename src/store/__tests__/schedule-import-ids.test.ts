/**
 * @file schedule-import-ids.test.ts
 * @description ARCH-SCHED-1 / ARCH-SCHED-10: schedule content imported into a LIVE editor
 * doc (Sections → Import, full-page import) is never re-hydrated, so it must enter the
 * doc with the ids the published app reads. Otherwise a later delete or reorder shifts
 * every positional id after it and visitors' bookmarks, reminder keys and session →
 * room links move to other items. Drives the real store, the real importers and the
 * Schedule tab's own patch helpers.
 */
import { createYjsEditorStore } from "@/store/editor-store.yjs";
import { parseSectionsFromJson } from "@/lib/section-transfer";
import { convertFullPage } from "@/lib/full-page-transfer";
import { newSession, readScheduleContent, removeDayPatch, scheduleSections } from "@/lib/editor/schedule-editing";
import { toSchedule, type ScheduleContentInput } from "@/lib/public/schedule";
import type { Page } from "@/types";

/** A schedule as a hand-made / exported JSON often holds it: no item ids at all. */
const ID_LESS_SCHEDULE = {
  days: [{ label: "Friday", date: "2026-07-10" }, { label: "Saturday", date: "2026-07-11" }],
  rooms: [{ name: "Hall A" }, { name: "Hall B" }, { name: "Hall C" }],
  categories: [{ label: "Workshop", color: "#4F46E5" }],
  levels: [],
  teams: [],
  artists: [],
  sessions: [
    { dayId: "day-0", roomId: "room-0", categoryId: "category-0", title: "A", start: "18:00" },
    { dayId: "day-0", roomId: "room-1", title: "B", start: "18:00" },
    { dayId: "day-0", roomId: "room-2", title: "C", start: "19:00" },
    { dayId: "day-1", roomId: "room-2", title: "D", start: "20:00" },
    { dayId: "day-1", roomId: "all", title: "E", start: "24:30" },
  ],
};

const SCHEDULE_SECTION = {
  id: "old-schedule-id",
  type: "schedule",
  label: "Schedule",
  show: true,
  layout: "full-width",
  content: ID_LESS_SCHEDULE,
};

function livePage(): Page {
  return {
    id: "page-1",
    owner_id: "owner-1",
    title: "Fest",
    sections: [
      { id: "about-1", type: "about", label: "About", show: true, sort_order: 0, layout: "card", content: { text: "Hi" } },
    ],
  } as unknown as Page;
}

type Store = ReturnType<typeof createYjsEditorStore>;

/** The edited schedule section's content as the store's materialized page holds it. */
function storedSchedule(store: Store): Record<string, unknown> {
  const [section] = scheduleSections(store.getState().page);
  if (!section) throw new Error("no schedule section");
  return section.content as Record<string, unknown>;
}

/** What the published app shows: session id → [title, room name] (bookmarks hang on the id). */
function appSessions(content: Record<string, unknown>): Record<string, [string, string]> {
  const schedule = toSchedule(content as ScheduleContentInput, "en");
  return Object.fromEntries(schedule.sessions.map((s) => [
    s.id,
    [s.title, schedule.rooms.find((r) => r.id === s.roomId)?.name ?? "(all rooms)"],
  ]));
}

/** `sessions` minus one id (what a delete must leave untouched). */
function without<T>(sessions: Record<string, T>, id: string): Record<string, T> {
  return Object.fromEntries(Object.entries(sessions).filter(([key]) => key !== id));
}

/** The Schedule tab's write: `update(patch)` → `updateSectionContent`. */
function update(store: Store, patch: Record<string, unknown>): void {
  const [section] = scheduleSections(store.getState().page);
  if (!section) throw new Error("no schedule section");
  store.getState().updateSectionContent(section.id, patch);
}

/** Sections → Import, exactly as `use-section-list-actions` applies it. */
function importSections(store: Store, json: string): void {
  const existing = store.getState().page?.sections ?? [];
  const imported = parseSectionsFromJson(json);
  store.getState().updatePage({
    sections: [...existing, ...imported.map((s, i) => ({ ...s, sort_order: existing.length + i }))],
  });
}

describe("schedule ids on import into a live doc (ARCH-SCHED-1)", () => {
  it("Sections → Import stores the app's ids, so deleting a session moves no other id", () => {
    const store = createYjsEditorStore();
    store.getState().setPage(livePage());
    importSections(store, JSON.stringify({ version: 1, sections: [SCHEDULE_SECTION] }));

    const stored = storedSchedule(store);
    const sessionIds = (stored.sessions as { id?: unknown }[]).map((s) => s.id);
    expect(sessionIds).toEqual(["session-0", "session-1", "session-2", "session-3", "session-4"]);
    expect((stored.days as { id?: unknown }[]).map((d) => d.id)).toEqual(["day-0", "day-1"]);
    const before = appSessions(stored);
    expect(appSessions(ID_LESS_SCHEDULE)).toEqual(before);

    // Delete session B, as SessionDetail's Delete does.
    const content = readScheduleContent(storedSchedule(store));
    update(store, { sessions: content.sessions.filter((s) => s.id !== "session-1") });

    const after = appSessions(storedSchedule(store));
    expect(after).toEqual(without(before, "session-1"));
  });

  it("deleting a room keeps every other session in its own room", () => {
    const store = createYjsEditorStore();
    store.getState().setPage(livePage());
    importSections(store, JSON.stringify([SCHEDULE_SECTION]));
    const before = appSessions(storedSchedule(store));

    // Rooms group → delete Hall B (`removeAt(1)`).
    const content = readScheduleContent(storedSchedule(store));
    update(store, { rooms: content.rooms.filter((_, i) => i !== 1) });

    const after = appSessions(storedSchedule(store));
    expect(after["session-0"]).toEqual(before["session-0"]);
    expect(after["session-2"]).toEqual(["C", "Hall C"]);
    expect(after["session-3"]).toEqual(["D", "Hall C"]);
    // Only Hall B's own session lost its room.
    expect(after["session-1"]).toEqual(["B", "(all rooms)"]);
  });

  it("Add session and Delete day work on imported days", () => {
    const store = createYjsEditorStore();
    store.getState().setPage(livePage());
    importSections(store, JSON.stringify([SCHEDULE_SECTION]));

    const content = readScheduleContent(storedSchedule(store));
    const friday = content.days[0]?.id;
    expect(friday).toBe("day-0");
    const added = newSession(content, friday ?? "", () => "new-session");
    update(store, { sessions: [...content.sessions, added] });
    const withNew = toSchedule(storedSchedule(store) as ScheduleContentInput, "en");
    expect(withNew.sessions.find((s) => s.id === "new-session")?.dayId).toBe("day-0");

    update(store, removeDayPatch(readScheduleContent(storedSchedule(store)), "day-0"));
    const afterDelete = toSchedule(storedSchedule(store) as ScheduleContentInput, "en");
    expect(afterDelete.days.map((d) => d.id)).toEqual(["day-1"]);
    expect(afterDelete.sessions.map((s) => s.id)).toEqual(["session-3", "session-4"]);
  });

  it("a full-page import stores the app's ids in the sections and their translations", () => {
    const store = createYjsEditorStore();
    store.getState().setPage(livePage());
    const result = convertFullPage(JSON.stringify({
      page: {
        title: "Fest",
        sections: [SCHEDULE_SECTION],
        translations: {
          es: { sections: { "old-schedule-id": { content: { sessions: [{ title: "A es" }, { title: "B es" }] } } } },
        },
      },
    }));
    store.getState().updatePage(result.updates);

    const stored = storedSchedule(store);
    expect((stored.sessions as { id?: unknown }[]).map((s) => s.id)).toEqual(
      ["session-0", "session-1", "session-2", "session-3", "session-4"],
    );
    const [section] = scheduleSections(store.getState().page);
    const es = (store.getState().page?.translations as Record<string, { sections: Record<string, { content: { sessions: { id?: unknown }[] } }> }> | undefined)
      ?.es?.sections[section?.id ?? ""];
    expect(es?.content.sessions.map((s) => s.id)).toEqual(["session-0", "session-1"]);
  });

  it("re-importing the same id-less file is still recognised as a duplicate", async () => {
    const { dedupeImportedSections } = await import("@/lib/section-transfer");
    const json = JSON.stringify([SCHEDULE_SECTION]);
    const first = parseSectionsFromJson(json);
    const second = parseSectionsFromJson(json);
    expect(dedupeImportedSections(second, first).skipped).toBe(1);
  });
});

describe("a live doc that already holds id-less schedule items (imported before the fix)", () => {
  it("the Schedule tab reads the app's ids, and its first edit stores them instead of shifting them", () => {
    const store = createYjsEditorStore();
    store.getState().setPage(livePage());
    // Simulate the old importer: id-less lists written straight into the live doc.
    store.getState().addSection("schedule");
    update(store, { ...ID_LESS_SCHEDULE });
    expect((storedSchedule(store).sessions as { id?: unknown }[])[0]?.id).toBeUndefined();
    const before = appSessions(storedSchedule(store));

    const content = readScheduleContent(storedSchedule(store));
    // Days have ids, so the Sessions group finds Friday's sessions and can add one.
    expect(content.days.map((d) => d.id)).toEqual(["day-0", "day-1"]);
    expect(content.sessions.filter((s) => s.dayId === "day-0")).toHaveLength(3);

    update(store, { sessions: content.sessions.filter((s) => s.id !== "session-2") });
    expect(appSessions(storedSchedule(store))).toEqual(without(before, "session-2"));
  });
});
