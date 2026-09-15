/**
 * @file editor-store.yjs.collab.test.ts
 * @description Regression coverage for the collab slice's per-page doc REBUILD.
 *
 * A Y.Doc is a UNION CRDT with one persistent clientID, so reusing ONE doc
 * across collab rooms leaks its struct/tombstone history between pages: page A's
 * sections bleed into page B, AND (worse) the tombstones from leaving A replay
 * when A is revisited — DELETING A's content and projecting it empty. `connect()`
 * must REBUILD the doc (fresh clientID) when switching pages, not merely clear
 * it. These tests assert the observable effect (no section bleed on a switch; a
 * same-page reconnect preserves content). The `@hocuspocus/provider` module is
 * mocked so no websocket is opened.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@hocuspocus/provider", () => {
  class HocuspocusProvider {
    configuration: Record<string, unknown>;
    synced = false;
    destroy = vi.fn();
    setAwarenessField = vi.fn();
    constructor(config: Record<string, unknown>) {
      this.configuration = config;
    }
  }
  return { HocuspocusProvider };
});

import { createYjsEditorStore } from "@/store/editor-store.yjs";
import { getCollabStore } from "@/store/editor-store.shared";
import type { Page } from "@/types";

function pageWith(id: string, sectionIds: string[]): Page {
  return {
    id,
    owner_id: "owner",
    title: `Page ${id}`,
    sections: sectionIds.map((sid, i) => ({
      id: sid,
      type: "about" as const,
      label: `Section ${sid}`,
      show: true,
      sort_order: i,
      layout: "card" as const,
      content: { text: sid, alignment: "left" as const },
    })),
  } as Page;
}

describe("collab slice — per-page doc rebuild (cross-room leakage / revisit-deletion guard)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("empties the doc when connecting to a DIFFERENT page (no section bleed)", () => {
    const store = createYjsEditorStore();
    const collab = getCollabStore(store);
    expect(collab).not.toBeNull();

    // Connected to page A, with A's sections hydrated into the shared doc.
    void collab!.getState().connect({ pageId: "page-A", token: "t" });
    store.getState().setPage(pageWith("page-A", ["a1", "a2"]));
    expect(store.getState().page?.sections?.map((s) => s.id)).toEqual(["a1", "a2"]);

    // Switch to page B: the doc must be reset FIRST so A's sections can't merge
    // into B's room. (B's own content would arrive from the server afterwards;
    // the provider is mocked here, so the doc is simply left empty.)
    void collab!.getState().connect({ pageId: "page-B", token: "t" });

    const sectionsAfter = store.getState().page?.sections ?? [];
    expect(sectionsAfter).toHaveLength(0);
    // Explicitly: NONE of page A's section ids survive into page B's doc.
    expect(sectionsAfter.some((s) => s.id === "a1" || s.id === "a2")).toBe(false);
  });

  it("does NOT reset on a same-page reconnect (preserves the doc)", () => {
    const store = createYjsEditorStore();
    const collab = getCollabStore(store);

    void collab!.getState().connect({ pageId: "page-A", token: "t" });
    store.getState().setPage(pageWith("page-A", ["a1", "a2"]));

    // Reconnect to the SAME page (e.g. after a dropped socket) — content stays.
    void collab!.getState().connect({ pageId: "page-A", token: "t" });

    expect(store.getState().page?.sections?.map((s) => s.id)).toEqual(["a1", "a2"]);
  });
});
