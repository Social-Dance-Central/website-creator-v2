/**
 * section-order: the store-mutating reorder helpers behind the row menu (top/bottom) and the
 * keyboard single-step swap. Driven against a real editor store so the assertions are on the
 * resulting section order, not on a mock call.
 */
import { describe, expect, it } from "vitest";
import { createEditorStore } from "@/store/editor-store";
import type { Page, Section } from "@/types";
import { moveByOne, moveTo } from "../section-order";

function storeWith(ids: string[]) {
  const store = createEditorStore();
  const sections = ids.map((id, i) => ({ id, type: "about", label: id, show: true, sort_order: i, layout: "card", content: {} }) as Section);
  store.getState().setPage({ id: "page-1", owner_id: "o", title: "T", sections } as Page);
  return store;
}
const order = (store: ReturnType<typeof createEditorStore>) => (store.getState().page?.sections ?? []).map((s) => s.id);

describe("moveTo", () => {
  it("moves a middle section to the top", () => {
    const store = storeWith(["a", "b", "c", "d"]);
    moveTo(store, "c", "top");
    expect(order(store)).toEqual(["c", "a", "b", "d"]);
  });

  it("moves a middle section to the bottom", () => {
    const store = storeWith(["a", "b", "c", "d"]);
    moveTo(store, "b", "bottom");
    expect(order(store)).toEqual(["a", "c", "d", "b"]);
  });

  it("is a no-op for an unknown id", () => {
    const store = storeWith(["a", "b"]);
    moveTo(store, "zzz", "top");
    expect(order(store)).toEqual(["a", "b"]);
  });

  it("does nothing when there is no page loaded", () => {
    const store = createEditorStore();
    expect(() => { moveTo(store, "a", "top"); }).not.toThrow();
    expect(store.getState().page).toBeNull();
  });
});

describe("moveByOne", () => {
  it("swaps with the next section going down and the previous one going up", () => {
    const store = storeWith(["a", "b", "c"]);
    moveByOne(store, "a", 1);
    expect(order(store)).toEqual(["b", "a", "c"]);
    moveByOne(store, "c", -1);
    expect(order(store)).toEqual(["b", "c", "a"]);
  });

  it("does not move past either end", () => {
    const store = storeWith(["a", "b", "c"]);
    moveByOne(store, "a", -1);
    moveByOne(store, "c", 1);
    expect(order(store)).toEqual(["a", "b", "c"]);
  });

  it("ignores an unknown id", () => {
    const store = storeWith(["a", "b"]);
    moveByOne(store, "nope", 1);
    expect(order(store)).toEqual(["a", "b"]);
  });
});
