import { describe, it, expect } from "vitest";
import { createEditorStore } from "@/store/editor-store";
import {
  trackSaveMarker,
  unsavedCount,
  historyCount,
  changesSince,
  rollbackTo,
} from "@/lib/editor/history";
import type { Page } from "@/types";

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
