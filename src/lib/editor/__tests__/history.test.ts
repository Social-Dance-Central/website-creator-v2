import { describe, it, expect, vi, afterEach } from "vitest";
import { createEditorStore } from "@/store/editor-store";
import {
  trackSaveMarker,
  trackHistory,
  historyEntries,
  unsavedCount,
  historyCount,
  changesSince,
  rollbackTo,
} from "@/lib/editor/history";
import type { Page } from "@/types";

// The history summarizer diffs real `pastStates[].page` snapshots, which only the
// Immer/zundo temporal store carries (the Y.Doc `.temporal` façade is a
// length-only placeholder — see editor-store.yjs.ts). Pin the flag off so
// `createEditorStore` is the Immer store under either test run; per-entry
// summaries stay valid Immer-path coverage. (C4c)
vi.mock("@/lib/editor/yjs/flag", () => ({ YJS_EDITOR_ENABLED: false }));

function makePage(): Page {
  return {
    id: "p1",
    owner_id: "o1",
    title: "Start",
    sections: [],
  } as Page;
}

function seededStore() {
  const store = createEditorStore();
  store.getState().setPage(makePage());
  store.getState().markSaved(); // establish a clean baseline
  trackSaveMarker(store);
  return store;
}

describe("history.unsavedCount", () => {
  it("is 0 on a clean store", () => {
    const store = seededStore();
    expect(unsavedCount(store)).toBe(0);
  });

  it("is 3 after three edits", () => {
    const store = seededStore();
    store.getState().updatePage({ title: "A" });
    store.getState().updatePage({ title: "B" });
    store.getState().updatePage({ title: "C" });
    expect(unsavedCount(store)).toBe(3);
  });

  it("is back to 0 after a save", () => {
    const store = seededStore();
    store.getState().updatePage({ title: "A" });
    store.getState().updatePage({ title: "B" });
    expect(unsavedCount(store)).toBe(2);
    store.getState().markSaved();
    expect(unsavedCount(store)).toBe(0);
  });
});

describe("history.rollbackTo / changesSince", () => {
  it("changesSince counts undo steps back to a target index", () => {
    const store = seededStore();
    store.getState().updatePage({ title: "A" });
    store.getState().updatePage({ title: "B" });
    store.getState().updatePage({ title: "C" });
    const len = historyCount(store);
    expect(changesSince(store, len)).toBe(0);
    expect(changesSince(store, len - 2)).toBe(2);
  });

  it("rollbackTo undoes exactly the changes since the target (redoable)", () => {
    const store = seededStore();
    store.getState().updatePage({ title: "A" });
    store.getState().updatePage({ title: "B" });
    store.getState().updatePage({ title: "C" });
    expect(store.getState().page?.title).toBe("C");
    const len = historyCount(store);
    rollbackTo(store, len - 2); // undo the last two edits (C, B) → back to A
    expect(store.getState().page?.title).toBe("A");
    // Redoable for one step (zundo redo restores the rolled-back changes).
    store.temporal.getState().redo(2);
    expect(store.getState().page?.title).toBe("C");
  });

  it("rollbackTo is a no-op at or past the target", () => {
    const store = seededStore();
    store.getState().updatePage({ title: "A" });
    const len = historyCount(store);
    rollbackTo(store, len);
    expect(store.getState().page?.title).toBe("A");
  });
});

describe("history.historyEntries (grouping)", () => {
  afterEach(() => { vi.useRealTimers(); });

  it.each([
    { title: "Updated hero title" },
    { hero_image: "https://example.com/hero.jpg" },
    { hero_video: "https://example.com/hero.mp4" },
  ])("summarizes actual persisted hero fields as hero edits: %j", (patch) => {
    const store = seededStore();
    const untrack = trackHistory(store);
    store.getState().updatePage(patch);
    expect(historyEntries(store)[0]?.summary).toBe("Edited hero");
    untrack();
  });

  it("collapses adjacent same-kind edits within 30s and splits past it", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 0, 1, 13, 0, 0));
    const store = seededStore();
    trackHistory(store);

    // three hero edits inside 30s → one group of 3
    store.getState().updatePage({ hero_blur: 1 });
    vi.advanceTimersByTime(5_000);
    store.getState().updatePage({ hero_blur: 2 });
    vi.advanceTimersByTime(5_000);
    store.getState().updatePage({ hero_blur: 3 });
    // 40s later → a new group
    vi.advanceTimersByTime(40_000);
    store.getState().updatePage({ hero_blur: 4 });

    const entries = historyEntries(store);
    expect(entries).toHaveLength(2);
    expect(entries[0]?.count).toBe(1); // newest first
    expect(entries[0]?.summary).toBe("Edited hero");
    expect(entries[1]?.count).toBe(3);
  });

  it("summarises structural changes and rolling back to a group undoes the burst", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 0, 1, 13, 0, 0));
    const store = seededStore();
    trackHistory(store);
    store.getState().updatePage({ hero_blur: 9 });
    const [entry] = historyEntries(store);
    expect(entry).toBeDefined();
    expect(changesSince(store, entry!.index)).toBe(1);
    rollbackTo(store, entry!.index);
    expect(store.getState().page?.hero_blur ?? 0).not.toBe(9);
  });
});
