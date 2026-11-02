/**
 * usePageDnd: the drag state machine behind the PagesPanel tree. Drives the hook's handlers with
 * synthetic dnd-kit events against a real editor store and asserts the resulting parent/ordering
 * in the store (re-nesting, adoption, invalid drops, flat hidden-page reorder).
 */
import { describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { DragEndEvent, DragMoveEvent, DragOverEvent, DragStartEvent } from "@dnd-kit/core";
import { createEditorStore } from "@/store/editor-store";
import { INDENT_WIDTH, type FlatItem } from "@/lib/editor/page-tree";
import type { Page, Section } from "@/types";
import { usePageDnd } from "../use-page-dnd";

function node(id: string, parent?: string): Section {
  return { id, type: "metadata", label: id, show: true, sort_order: 0, layout: "card", content: {}, navigation_mode: "page", page_slug: id, parent_section_id: parent } as Section;
}

function setup(sections: Section[], flatVisible: FlatItem[], leaf: string[] = []) {
  const store = createEditorStore();
  store.getState().setPage({ id: "p", owner_id: "o", title: "T", sections } as Page);
  const visibleIds = flatVisible.map((f) => f.id);
  const hook = renderHook(() => usePageDnd({ storeApi: store, visibleIds, flatVisible, leafIds: new Set(leaf) }));
  const parentOf = (id: string) => store.getState().page?.sections?.find((s) => s.id === id)?.parent_section_id ?? null;
  const order = () => (store.getState().page?.sections ?? []).map((s) => s.id);
  return { store, hook, parentOf, order };
}

const start = (id: string) => ({ active: { id } }) as unknown as DragStartEvent;
const move = (x: number) => ({ delta: { x, y: 0 } }) as unknown as DragMoveEvent;
const over = (id?: string) => ({ over: id ? { id } : null }) as unknown as DragOverEvent;
const end = (active: string, overId?: string) => ({ active: { id: active }, over: overId ? { id: overId } : null }) as unknown as DragEndEvent;

const FLAT: FlatItem[] = [
  { id: "a", depth: 0, parentId: null },
  { id: "b", depth: 0, parentId: null },
  { id: "c", depth: 0, parentId: null },
];
const SECTIONS = [node("a"), node("b"), node("c")];

describe("usePageDnd: live drag state", () => {
  it("tracks the active row, the last hovered row and the horizontal offset, and projects depth", () => {
    const { hook } = setup(SECTIONS, FLAT);
    expect(hook.result.current.projected).toBeNull();

    act(() => { hook.result.current.handleDragStart(start("b")); });
    expect(hook.result.current.activeDragId).toBe("b");
    expect(hook.result.current.overDragId).toBe("b");

    act(() => { hook.result.current.handleDragOver(over("c")); });
    expect(hook.result.current.overDragId).toBe("c");
    // Pointer strays into empty space: keep the last row we were over.
    act(() => { hook.result.current.handleDragOver(over()); });
    expect(hook.result.current.overDragId).toBe("c");

    act(() => { hook.result.current.handleDragMove(move(INDENT_WIDTH)); });
    expect(hook.result.current.dragOffsetX).toBe(INDENT_WIDTH);
    // Dragging "b" one step right below "c" nests it one level under "c".
    expect(hook.result.current.projected).toEqual({ depth: 1, parentId: "c" });

    act(() => { hook.result.current.resetDrag(); });
    expect(hook.result.current.activeDragId).toBeNull();
    expect(hook.result.current.overDragId).toBeNull();
    expect(hook.result.current.dragOffsetX).toBe(0);
    expect(hook.result.current.projected).toBeNull();
  });

  it("does not project for a hidden (non-visible) row", () => {
    const store = createEditorStore();
    store.getState().setPage({ id: "p", owner_id: "o", title: "T", sections: [...SECTIONS, node("hidden")] } as Page);
    const { result } = renderHook(() => usePageDnd({ storeApi: store, visibleIds: ["a", "b", "c"], flatVisible: FLAT, leafIds: new Set() }));
    act(() => { result.current.handleDragStart(start("hidden")); });
    act(() => { result.current.handleDragOver(over("a")); });
    expect(result.current.projected).toBeNull();
  });
});

describe("usePageDnd: drop on the nav-visible tree", () => {
  it("re-slots the visible ids on a plain vertical drop, leaving parents untouched", () => {
    const { hook, order, parentOf } = setup(SECTIONS, FLAT);
    act(() => { hook.result.current.handleDragStart(start("a")); });
    act(() => { hook.result.current.handleDragEnd(end("a", "c")); });
    expect(order()).toEqual(["b", "c", "a"]);
    expect(parentOf("a")).toBeNull();
    expect(hook.result.current.activeDragId).toBeNull();
  });

  it("re-parents the row when dropped with a rightward offset", () => {
    const { hook, order, parentOf } = setup(SECTIONS, FLAT);
    act(() => { hook.result.current.handleDragStart(start("c")); });
    act(() => { hook.result.current.handleDragMove(move(INDENT_WIDTH)); });
    act(() => { hook.result.current.handleDragEnd(end("c", "b")); });
    // Dropped on b's slot, one step right: lands after a, nested under a.
    expect(order()).toEqual(["a", "c", "b"]);
    expect(parentOf("c")).toBe("a");
  });

  it("adopts a nested subtree when dropped at the top of its subtree", () => {
    const sections = [node("a"), node("b"), node("c", "b"), node("d")];
    const flat: FlatItem[] = [
      { id: "a", depth: 0, parentId: null },
      { id: "b", depth: 0, parentId: null },
      { id: "c", depth: 1, parentId: "b" },
      { id: "d", depth: 0, parentId: null },
    ];
    const { hook, parentOf } = setup(sections, flat);
    // Drop d at top level in the gap between b and its child c: c is re-derived to nest under d.
    act(() => { hook.result.current.handleDragStart(start("d")); });
    act(() => { hook.result.current.handleDragEnd(end("d", "c")); });
    expect(parentOf("d")).toBeNull();
    expect(parentOf("c")).toBe("d");
  });

  it("never nests under a leaf row (external link)", () => {
    const { hook, parentOf } = setup(SECTIONS, FLAT, ["a"]);
    act(() => { hook.result.current.handleDragStart(start("c")); });
    act(() => { hook.result.current.handleDragMove(move(INDENT_WIDTH * 3)); });
    act(() => { hook.result.current.handleDragEnd(end("c", "b")); });
    expect(parentOf("c")).not.toBe("a");
  });

  it("ignores an invalid drop onto the row's own descendant", () => {
    const sections = [node("a"), node("b", "a"), node("c")];
    const flat: FlatItem[] = [
      { id: "a", depth: 0, parentId: null },
      { id: "b", depth: 1, parentId: "a" },
      { id: "c", depth: 0, parentId: null },
    ];
    const { hook, order, parentOf } = setup(sections, flat);
    act(() => { hook.result.current.handleDragStart(start("a")); });
    act(() => { hook.result.current.handleDragEnd(end("a", "b")); });
    expect(order()).toEqual(["a", "b", "c"]);
    expect(parentOf("b")).toBe("a");
    expect(hook.result.current.activeDragId).toBeNull();
  });

  it("just resets when dropped outside any row", () => {
    const { hook, order } = setup(SECTIONS, FLAT);
    act(() => { hook.result.current.handleDragStart(start("a")); });
    act(() => { hook.result.current.handleDragEnd(end("a")); });
    expect(order()).toEqual(["a", "b", "c"]);
    expect(hook.result.current.activeDragId).toBeNull();
  });
});

describe("usePageDnd: drop on the hidden-pages flat list", () => {
  function hidden() {
    const store = createEditorStore();
    store.getState().setPage({ id: "p", owner_id: "o", title: "T", sections: [node("v"), node("h1"), node("h2"), node("h3")] } as Page);
    const hook = renderHook(() => usePageDnd({ storeApi: store, visibleIds: ["v"], flatVisible: [{ id: "v", depth: 0, parentId: null }], leafIds: new Set() }));
    const order = () => (store.getState().page?.sections ?? []).map((s) => s.id);
    return { hook, order };
  }

  it("reorders positionally without re-nesting", () => {
    const { hook, order } = hidden();
    act(() => { hook.result.current.handleDragEnd(end("h3", "h1")); });
    expect(order()).toEqual(["v", "h3", "h1", "h2"]);
  });

  it("does nothing when dropped on itself or onto an unknown id", () => {
    const { hook, order } = hidden();
    act(() => { hook.result.current.handleDragEnd(end("h1", "h1")); });
    act(() => { hook.result.current.handleDragEnd(end("h1", "ghost")); });
    expect(order()).toEqual(["v", "h1", "h2", "h3"]);
  });
});
