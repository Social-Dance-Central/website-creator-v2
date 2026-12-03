/**
 * useSectionsDnd: dropping a section row in another page's group (or on a page
 * group header) moves it to that page, then reorders. Runs against a real editor store.
 */
import { describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { DragEndEvent } from "@dnd-kit/core";
import { createEditorStore } from "@/store/editor-store";
import { getSectionAssignment, groupContentByPage, MAIN_PAGE_ID } from "@/lib/page-nodes";
import type { Page, Section } from "@/types";
import { pageGroupDropId, useSectionsDnd } from "../use-sections-dnd";

const node = (id: string, slug: string): Section =>
  ({ id, type: "metadata", label: id, show: true, layout: "card", navigation_mode: "page", page_slug: slug, content: {} }) as unknown as Section;
const onMain = (id: string): Section =>
  ({ id, type: "about", label: id, show: true, layout: "card", navigation_mode: "menu", content: { text: id } }) as unknown as Section;
const onPage = (id: string, nodeId: string): Section =>
  ({
    id, type: "about", label: id, show: true, layout: "card", content: { text: id },
    navigation_mode: "hidden", hidden_location: "parent", hidden_parent_id: nodeId,
  }) as unknown as Section;

function setup(sections: Section[]) {
  const store = createEditorStore();
  store.getState().setPage({
    id: "page-1", owner_id: "o", title: "T",
    sections: sections.map((s, i) => ({ ...s, sort_order: i })),
  } as Page);
  const { result } = renderHook(() => useSectionsDnd(store));
  const drop = (active: string, over: string | null) => {
    act(() => {
      result.current.handleDragEnd({ active: { id: active }, over: over ? { id: over } : null } as unknown as DragEndEvent);
    });
  };
  const all = () => store.getState().page?.sections ?? [];
  const target = (id: string) => getSectionAssignment(all().find((s) => s.id === id)!).target;
  const grouped = () => groupContentByPage(all());
  return { drop, target, grouped, all };
}

describe("useSectionsDnd", () => {
  it("reorders within the same page without re-assigning", () => {
    const t = setup([onMain("a"), onMain("b"), onMain("c")]);
    t.drop("c", "a");
    expect(t.grouped().main.map((s) => s.id)).toEqual(["c", "a", "b"]);
    expect(t.all().find((s) => s.id === "c")?.navigation_mode).toBe("menu");
  });

  it("moves a main-page section onto a sub-page when dropped on one of its rows", () => {
    const t = setup([node("p1", "about-us"), onMain("a"), onPage("x", "p1"), onPage("y", "p1")]);
    t.drop("a", "y");
    expect(t.target("a")).toBe("p1");
    expect(t.grouped().main).toHaveLength(0);
    expect(t.grouped().byNodeId.get("p1")?.map((s) => s.id)).toEqual(["x", "y", "a"]);
  });

  it("moves a sub-page section back to the main page (in the menu)", () => {
    const t = setup([node("p1", "about-us"), onMain("a"), onPage("x", "p1")]);
    t.drop("x", "a");
    expect(t.target("x")).toBe(MAIN_PAGE_ID);
    expect(t.all().find((s) => s.id === "x")?.navigation_mode).toBe("menu");
    expect(t.grouped().main.map((s) => s.id)).toEqual(["x", "a"]);
  });

  it("moves a section onto an EMPTY page via its group header", () => {
    const t = setup([node("p1", "about-us"), onMain("a"), onMain("b")]);
    t.drop("b", pageGroupDropId("p1"));
    expect(t.target("b")).toBe("p1");
    expect(t.grouped().main.map((s) => s.id)).toEqual(["a"]);
  });

  it("a header drop puts the section first on that page", () => {
    const t = setup([node("p1", "about-us"), onPage("x", "p1"), onPage("y", "p1"), onMain("a")]);
    t.drop("a", pageGroupDropId("p1"));
    expect(t.grouped().byNodeId.get("p1")?.map((s) => s.id)).toEqual(["a", "x", "y"]);
  });

  it("a header drop on Main moves a sub-page section to the top of Main", () => {
    const t = setup([node("p1", "about-us"), onMain("a"), onPage("x", "p1")]);
    t.drop("x", pageGroupDropId("main"));
    expect(t.target("x")).toBe(MAIN_PAGE_ID);
    expect(t.grouped().main.map((s) => s.id)).toEqual(["x", "a"]);
  });

  it("ignores drops outside any target", () => {
    const t = setup([onMain("a"), onMain("b")]);
    const before = t.all().map((s) => s.id);
    t.drop("a", null);
    expect(t.all().map((s) => s.id)).toEqual(before);
  });
});
