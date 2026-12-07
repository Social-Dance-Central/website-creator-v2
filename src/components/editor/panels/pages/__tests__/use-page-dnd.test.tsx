/**
 * usePageDnd: the drag state machine behind the PagesPanel tree. Drives the hook's handlers with
 * synthetic dnd-kit events against a real editor store and asserts the resulting parent/ordering
 * in the store (re-nesting, adoption, invalid drops, flat hidden-page reorder, and a drop on
 * the other list, which changes the row's kind).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { CollisionDetection, DragEndEvent, DragMoveEvent, DragOverEvent, DragStartEvent } from "@dnd-kit/core";
import { createEditorStore } from "@/store/editor-store";
import { INDENT_WIDTH, type FlatItem } from "@/lib/editor/page-tree";
import type { Page, Section } from "@/types";
import { toast } from "sonner";
import { PAGE_LIST_DROP_ID, usePageDnd } from "../use-page-dnd";

vi.mock("sonner", () => ({ toast: { message: vi.fn() } }));

function node(id: string, parent?: string): Section {
  return { id, type: "metadata", label: id, show: true, sort_order: 0, layout: "card", content: {}, navigation_mode: "page", page_slug: id, parent_section_id: parent } as Section;
}

/**
 * What dnd-kit reports while the pointer is ON row `overId` of the other list: the collision is
 * marked aimed (see `collisionDetection`) and carries that row's position.
 */
function aimedAt(active: string, overId: string, draggedTop = 0, overTop = 100) {
  const rect = (top: number) => ({ top, height: 40 });
  return {
    active: { id: active, rect: { current: { translated: rect(draggedTop) } } },
    over: { id: overId, rect: rect(overTop) },
    collisions: [{ id: overId, data: { aimed: true, droppableContainer: { rect: { current: rect(overTop) } } } }],
  };
}

/** A hidden page: it shows in the flat "Hidden pages" list, not in the tree. */
function hiddenNode(id: string): Section {
  return { ...node(id), navigation_mode: "hidden", hidden_location: "page" } as Section;
}

function setup(sections: Section[], flatVisible: FlatItem[], leaf: string[] = [], hiddenIds: string[] = []) {
  const store = createEditorStore();
  store.getState().setPage({ id: "p", owner_id: "o", title: "T", sections } as Page);
  const visibleIds = flatVisible.map((f) => f.id);
  const hook = renderHook(() => usePageDnd({ storeApi: store, visibleIds, hiddenIds, flatVisible, leafIds: new Set(leaf) }));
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
    store.getState().setPage({ id: "p", owner_id: "o", title: "T", sections: [...SECTIONS, hiddenNode("hidden")] } as Page);
    const { result } = renderHook(() => usePageDnd({ storeApi: store, visibleIds: ["a", "b", "c"], hiddenIds: ["hidden"], flatVisible: FLAT, leafIds: new Set() }));
    act(() => { result.current.handleDragStart(start("hidden")); });
    act(() => { result.current.handleDragOver(aimedAt("hidden", "a") as unknown as DragOverEvent); });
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
    store.getState().setPage({ id: "p", owner_id: "o", title: "T", sections: [node("v"), hiddenNode("h1"), hiddenNode("h2"), hiddenNode("h3")] } as Page);
    const hook = renderHook(() => usePageDnd({ storeApi: store, visibleIds: ["v"], hiddenIds: ["h1", "h2", "h3"], flatVisible: [{ id: "v", depth: 0, parentId: null }], leafIds: new Set() }));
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

describe("usePageDnd: drop on the other list changes the row's kind", () => {
  beforeEach(() => { vi.mocked(toast.message).mockClear(); });

  // Rows are 40px tall. The pointer is ON the row `overId` (an aimed collision); `draggedTop` is
  // where the dragged row's top is while that row sits at `overTop`.
  const endAt = (active: string, overId: string, draggedTop = 0, overTop = 100) =>
    aimedAt(active, overId, draggedTop, overTop) as unknown as DragEndEvent;
  const moveAt = (active: string, overId: string, draggedTop: number, overTop: number) =>
    ({ delta: { x: 0, y: 0 }, ...aimedAt(active, overId, draggedTop, overTop) }) as unknown as DragMoveEvent;
  const overAt = (active: string, overId: string, draggedTop = 0, overTop = 100) =>
    aimedAt(active, overId, draggedTop, overTop) as unknown as DragOverEvent;

  /** Info with Venue nested under it, plus one hidden page with a section placed on it. */
  function site() {
    const sections = [
      node("info"),
      node("venue", "info"),
      hiddenNode("promo"),
      { ...node("promo-text"), type: "about", navigation_mode: "hidden", hidden_location: "parent", hidden_parent_id: "promo", page_slug: undefined } as Section,
    ];
    const flat: FlatItem[] = [
      { id: "info", depth: 0, parentId: null },
      { id: "venue", depth: 1, parentId: "info" },
    ];
    const ctx = setup(sections, flat, [], ["promo"]);
    const get = (id: string) => ctx.store.getState().page?.sections?.find((s) => s.id === id);
    return { ...ctx, get };
  }

  it("lists a hidden page in the menu beside the row it is dropped above: a sub-page with the same parent", () => {
    const { hook, store, order, get } = site();
    const before = store.getState().page?.sections;
    act(() => { hook.result.current.handleDragStart(start("promo")); });
    act(() => { hook.result.current.handleDragEnd(endAt("promo", "venue", 0, 100)); });

    expect(get("promo")).toMatchObject({ navigation_mode: "page", page_slug: "promo", parent_section_id: "info" });
    expect(get("promo")?.hidden_location).toBeUndefined();
    expect(order()).toEqual(["info", "promo", "venue", "promo-text"]);
    // Its section stays placed on it.
    expect(get("promo-text")?.hidden_parent_id).toBe("promo");
    expect(hook.result.current.activeDragId).toBeNull();

    // Kind, parent and position are one edit.
    expect(store.temporal.getState().pastStates).toHaveLength(1);
    act(() => { store.temporal.getState().undo(); });
    expect(store.getState().page?.sections).toEqual(before);
  });

  it("lands below the row when released under its middle", () => {
    const { hook, order, get } = site();
    act(() => { hook.result.current.handleDragEnd(endAt("promo", "info", 100, 90)); });
    expect(order()).toEqual(["info", "promo", "venue", "promo-text"]);
    // Beside Info, so at the top level (Venue stays under Info).
    expect(get("promo")?.parent_section_id).toBeUndefined();
    expect(get("venue")?.parent_section_id).toBe("info");
  });

  it("hides a page dropped on the hidden list, moves its nested pages up and names them", () => {
    const { hook, order, get } = site();
    act(() => { hook.result.current.handleDragEnd(endAt("info", "promo", 100, 90)); });

    expect(get("info")).toMatchObject({ navigation_mode: "hidden", hidden_location: "page", page_slug: "info" });
    expect(get("info")?.parent_section_id).toBeUndefined();
    expect(get("venue")?.parent_section_id).toBeUndefined();
    expect(order()).toEqual(["venue", "promo", "info", "promo-text"]);
    expect(toast.message).toHaveBeenCalledWith("Moved up one level: venue", expect.anything());
  });

  it("puts a row dropped on a list's title first in that list", () => {
    const { hook, order, get } = site();
    act(() => { hook.result.current.handleDragEnd(endAt("promo", PAGE_LIST_DROP_ID.tree)); });
    expect(get("promo")).toMatchObject({ navigation_mode: "page" });
    expect(get("promo")?.parent_section_id).toBeUndefined();
    expect(order()).toEqual(["promo", "info", "venue", "promo-text"]);

    act(() => { hook.result.current.handleDragEnd(endAt("venue", PAGE_LIST_DROP_ID.hidden)); });
    expect(get("venue")).toMatchObject({ navigation_mode: "hidden", hidden_location: "page" });
    expect(toast.message).not.toHaveBeenCalled();
  });

  it("says what a drop would do while the row is over the other list", () => {
    const { hook } = site();
    act(() => { hook.result.current.handleDragStart(start("promo")); });
    expect(hook.result.current.listDrop).toBeNull();

    act(() => { hook.result.current.handleDragOver(overAt("promo", "venue", 0, 100)); });
    // Venue is shown under Info, so that is where the row would land.
    expect(hook.result.current.listDrop).toEqual({ list: "tree", overId: "venue", after: false, kind: "page", parentId: "info" });
    act(() => { hook.result.current.handleDragMove(moveAt("promo", "venue", 120, 100)); });
    expect(hook.result.current.listDrop).toMatchObject({ overId: "venue", after: true });

    // The row and the side come from the collision itself, so a move event that still
    // names the previous row as `over` cannot leave the side of that previous row behind.
    const stale = { ...moveAt("promo", "info", 90, 60), over: { id: "venue", rect: { top: 100, height: 40 } } } as unknown as DragMoveEvent;
    act(() => { hook.result.current.handleDragMove(stale); });
    expect(hook.result.current.listDrop).toMatchObject({ overId: "info", after: true });
    act(() => { hook.result.current.handleDragOver(overAt("promo", "venue", 90, 100)); });
    expect(hook.result.current.listDrop).toMatchObject({ overId: "venue", after: false });

    // The pointer leaves the other list: no kind change is on offer any more.
    act(() => { hook.result.current.handleDragMove({ delta: { x: 0, y: 0 }, active: { id: "promo" }, over: { id: "venue" }, collisions: [{ id: "venue" }] } as unknown as DragMoveEvent); });
    expect(hook.result.current.listDrop).toBeNull();

    act(() => { hook.result.current.handleDragOver(overAt("promo", PAGE_LIST_DROP_ID.tree)); });
    expect(hook.result.current.listDrop).toMatchObject({ list: "tree", overId: undefined, kind: "page" });

    // A row of the tree over its own list is a plain re-nest, not a kind change.
    act(() => { hook.result.current.resetDrag(); });
    act(() => { hook.result.current.handleDragStart(start("venue")); });
    act(() => { hook.result.current.handleDragOver(over("info")); });
    expect(hook.result.current.listDrop).toBeNull();
  });

  it("leaves a row that can't change kind (a legacy submenu) where it is", () => {
    const legacy = { ...node("salsa", "info"), type: "about", navigation_mode: "submenu", page_slug: undefined } as Section;
    const sections = [node("info"), legacy, hiddenNode("promo")];
    const flat: FlatItem[] = [
      { id: "info", depth: 0, parentId: null },
      { id: "salsa", depth: 1, parentId: "info" },
    ];
    const { hook, store } = setup(sections, flat, [], ["promo"]);
    const before = store.getState().page?.sections;

    act(() => { hook.result.current.handleDragStart(start("salsa")); });
    act(() => { hook.result.current.handleDragOver(overAt("salsa", "promo")); });
    expect(hook.result.current.listDrop).toBeNull();
    act(() => { hook.result.current.handleDragEnd(endAt("salsa", "promo")); });
    // On the list's title too: the drop is refused, not taken for a move inside the menu.
    act(() => { hook.result.current.handleDragEnd(endAt("salsa", PAGE_LIST_DROP_ID.hidden)); });

    expect(store.getState().page?.sections).toEqual(before);
    expect(store.temporal.getState().pastStates).toHaveLength(0);
  });

  it("does nothing when the nearest row is in the other list but the pointer is not on it", () => {
    const { hook, store } = site();
    const before = store.getState().page?.sections;
    // Let go below the lists, or out over the preview: dnd-kit still names the nearest row.
    act(() => { hook.result.current.handleDragStart(start("info")); });
    act(() => { hook.result.current.handleDragEnd(end("info", "promo")); });
    act(() => { hook.result.current.handleDragStart(start("promo")); });
    act(() => { hook.result.current.handleDragOver(over("venue")); });
    expect(hook.result.current.listDrop).toBeNull();
    act(() => { hook.result.current.handleDragEnd(end("promo", "venue")); });

    expect(store.getState().page?.sections).toEqual(before);
    expect(store.temporal.getState().pastStates).toHaveLength(0);
    expect(hook.result.current.activeDragId).toBeNull();
  });
});

describe("usePageDnd: a row dropped beside a row lands where that row is shown", () => {
  it("stays at the top level beside a row whose parent the list does not show", () => {
    // Searching shows Venue alone, at the top level: its parent Info is filtered out.
    const sections = [node("info"), node("venue", "info"), hiddenNode("promo")];
    const flat: FlatItem[] = [{ id: "venue", depth: 0, parentId: null }];
    const { hook, parentOf } = setup(sections, flat, [], ["promo"]);
    const dropOn = aimedAt("promo", "venue") as unknown as DragEndEvent;

    act(() => { hook.result.current.handleDragStart(start("promo")); });
    act(() => { hook.result.current.handleDragOver(dropOn as unknown as DragOverEvent); });
    expect(hook.result.current.listDrop).toMatchObject({ overId: "venue", parentId: undefined });
    act(() => { hook.result.current.handleDragEnd(dropOn); });
    expect(parentOf("promo")).toBeNull();
  });
});

describe("usePageDnd: which row a drag is over", () => {
  // The tree (Info, Venue) sits above the hidden list (its title, a 6px gap, then two rows 2px apart).
  // Rows are 40px tall and 300px wide. `onScreen` is what the browser has under a point: the rows'
  // rectangles, except where the sidebar's scrolling has clipped them away.
  type Box = { top: number; bottom: number; left: number; right: number; width: number; height: number };
  const rects = new Map<string, Box>();
  const nodes = new Map<string, HTMLElement>();
  const treeRows = document.createElement("div");
  const hiddenRows = document.createElement("div");
  const place = (id: string, top: number, parent?: HTMLElement) => {
    rects.set(id, { top, bottom: top + 40, left: 0, right: 300, width: 300, height: 40 });
    const element = document.createElement("div");
    parent?.append(element);
    nodes.set(id, element);
  };
  place("info", 0, treeRows);
  place("venue", 42, treeRows);
  place(PAGE_LIST_DROP_ID.hidden, 100);
  place("promo", 146, hiddenRows);
  place("old", 188, hiddenRows);
  const containers = [...rects.keys()].map((id) => ({ id, node: { current: nodes.get(id) } }));
  const inside = (box: Box, x: number, y: number) => x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
  const boxOfRows = (ids: string[]): Box => {
    const first = rects.get(ids[0]!)!;
    const last = rects.get(ids.at(-1)!)!;
    return { ...first, bottom: last.bottom, height: last.bottom - first.top };
  };

  /**
   * The row (or title) the drag of `activeId` is over, and whether the pointer is on it (`aimed`):
   * only then may the drop change the page's kind. `clipped` rows are scrolled out of the sidebar.
   */
  function overWhen(activeId: string, pointer: { x: number; y: number } | null, clipped: string[] = []) {
    const sections = [node("info"), node("venue"), hiddenNode("promo"), hiddenNode("old")];
    const flat: FlatItem[] = [{ id: "info", depth: 0, parentId: null }, { id: "venue", depth: 0, parentId: null }];
    const { hook } = setup(sections, flat, [], ["promo", "old"]);
    const onScreen = (x: number, y: number) => {
      const found: Element[] = [];
      for (const [id, box] of rects) if (!clipped.includes(id) && inside(box, x, y)) found.push(nodes.get(id)!);
      if (clipped.length === 0 && inside(boxOfRows(["info", "venue"]), x, y)) found.push(treeRows);
      if (inside(boxOfRows(["promo", "old"]), x, y)) found.push(hiddenRows);
      return found;
    };
    // jsdom does no layout, so it has no elementsFromPoint of its own.
    Object.defineProperty(document, "elementsFromPoint", { configurable: true, value: onScreen });
    // The dragged row is drawn around the pointer (or at the top with no pointer).
    const top = (pointer?.y ?? 20) - 20;
    const args = {
      active: { id: activeId },
      collisionRect: { top, bottom: top + 40, left: 0, right: 300, width: 300, height: 40 },
      droppableRects: rects,
      droppableContainers: containers,
      pointerCoordinates: pointer,
    } as unknown as Parameters<CollisionDetection>[0];
    const first = hook.result.current.collisionDetection(args)[0];
    return { id: first?.id, aimed: first?.data?.aimed === true };
  }

  it("marks a row of the other list as aimed only while the pointer is on it", () => {
    expect(overWhen("venue", { x: 150, y: 160 })).toEqual({ id: "promo", aimed: true });
    expect(overWhen("venue", { x: 150, y: 120 })).toEqual({ id: PAGE_LIST_DROP_ID.hidden, aimed: true });
    // The gap between two of its rows still counts, so the line does not flicker there.
    expect(overWhen("venue", { x: 150, y: 187 })).toMatchObject({ aimed: true });
    // And the other way: a hidden page held over a row of the tree.
    expect(overWhen("promo", { x: 150, y: 60 })).toEqual({ id: "venue", aimed: true });
  });

  it("does not aim at the other list from beside, above or below it, however near", () => {
    // Level with Promo but out over the preview: the nearest row is Promo, and that is all it is.
    expect(overWhen("venue", { x: 700, y: 160 })).toEqual({ id: "promo", aimed: false });
    // A few pixels under its last row, or over its title: no tolerance at the edges.
    expect(overWhen("venue", { x: 150, y: 231 })).toEqual({ id: "old", aimed: false });
    expect(overWhen("venue", { x: 150, y: 97 })).toMatchObject({ aimed: false });
    expect(overWhen("venue", { x: 150, y: 400 })).toMatchObject({ aimed: false });
    // No pointer (a keyboard drag): never aimed.
    expect(overWhen("venue", null)).toMatchObject({ aimed: false });
  });

  it("does not aim at a row that is scrolled out of the sidebar, even under the pointer", () => {
    // The tree has scrolled up behind the tabs: its rows keep their rectangles, but the browser
    // has the tabs there. A hidden page let go over them stays a hidden page.
    expect(overWhen("promo", { x: 150, y: 60 }, ["info", "venue"])).toMatchObject({ aimed: false });
    expect(overWhen("promo", { x: 150, y: 41 }, ["info", "venue"])).toMatchObject({ aimed: false });
  });

  it("still sorts inside its own list by nearness", () => {
    expect(overWhen("venue", { x: 150, y: 10 })).toEqual({ id: "info", aimed: false });
    expect(overWhen("info", { x: 150, y: 70 })).toEqual({ id: "venue", aimed: false });
  });
});
