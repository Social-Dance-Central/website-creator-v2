import { describe, it, expect } from "vitest";
import { createEditorStore } from "@/store/editor-store";
import { trackSaveMarker, unsavedCount } from "@/lib/editor/history";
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
