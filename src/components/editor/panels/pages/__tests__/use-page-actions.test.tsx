/**
 * usePageActions: the row actions of the Pages tree (add by kind, select + preview sync, indent /
 * outdent, duplicate) against a real editor store and the real UI store.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { createEditorStore } from "@/store/editor-store";
import { useUIStore } from "@/store";
import type { Page, Section } from "@/types";
import { usePageActions } from "../use-page-actions";

function page(over: Partial<Section> & { id: string }): Section {
  return { type: "metadata", label: over.id, show: true, sort_order: 0, layout: "card", content: {}, navigation_mode: "page", page_slug: over.id, ...over } as Section;
}

function setup(sections: Section[], leaf: string[] = []) {
  const store = createEditorStore();
  store.getState().setPage({ id: "p", owner_id: "o", title: "T", sections } as Page);
  const setSelectedId = vi.fn();
  const tree = sections.map((node) => ({ node, depth: node.parent_section_id ? 1 : 0 }));
  const hook = renderHook(() =>
    usePageActions({ storeApi: store, visibleTree: tree, pageNodes: sections, leafIds: new Set(leaf), setSelectedId }),
  );
  const get = (id: string) => store.getState().page?.sections?.find((s) => s.id === id);
  return { store, hook, setSelectedId, get };
}

beforeEach(() => {
  useUIStore.getState().setPreviewSlug(null);
});

describe("handleAddKind", () => {
  it.each([
    ["page", "New page", { navigation_mode: "page" }],
    ["submenu", "New submenu", { navigation_mode: "submenu" }],
    ["external", "External link", { navigation_mode: "external" }],
    ["hidden", "Hidden page", { navigation_mode: "hidden", hidden_location: "page" }],
  ] as const)("adds a %s node labelled %j", (kind, label, expected) => {
    const { store, hook } = setup([]);
    act(() => { hook.result.current.handleAddKind(kind); });
    const added = store.getState().page?.sections?.[0];
    expect(added).toMatchObject({ type: "metadata", label, show: true, ...expected });
  });
});

describe("handleSelect", () => {
  it("opens the detail and moves the live preview to a routable page", () => {
    const { hook, setSelectedId } = setup([page({ id: "events" })]);
    act(() => { hook.result.current.handleSelect("events"); });
    expect(setSelectedId).toHaveBeenCalledWith("events");
    expect(useUIStore.getState().previewSlug).toBe("events");
  });

  it("follows a hidden page that has its own URL", () => {
    const { hook } = setup([page({ id: "secret", navigation_mode: "hidden", hidden_location: "page" })]);
    act(() => { hook.result.current.handleSelect("secret"); });
    expect(useUIStore.getState().previewSlug).toBe("secret");
  });

  it("leaves the preview alone for nodes that own no route (submenu, hidden-in-parent, unknown id)", () => {
    const { hook, setSelectedId } = setup([
      page({ id: "menu", navigation_mode: "submenu", page_slug: undefined }),
      page({ id: "child", navigation_mode: "hidden", hidden_location: "parent" }),
    ]);
    act(() => { hook.result.current.handleSelect("menu"); });
    act(() => { hook.result.current.handleSelect("child"); });
    act(() => { hook.result.current.handleSelect("ghost"); });
    expect(setSelectedId).toHaveBeenCalledTimes(3);
    expect(useUIStore.getState().previewSlug).toBeNull();
  });
});

describe("handleIndent / handleOutdent", () => {
  it("indents under the previous sibling", () => {
    const { hook, get } = setup([page({ id: "a" }), page({ id: "b" })]);
    act(() => { hook.result.current.handleIndent("b"); });
    expect(get("b")?.parent_section_id).toBe("a");
  });

  it("cannot indent the first row or under a leaf (external link)", () => {
    const first = setup([page({ id: "a" }), page({ id: "b" })]);
    act(() => { first.hook.result.current.handleIndent("a"); });
    expect(first.get("a")?.parent_section_id).toBeUndefined();

    const leaf = setup([page({ id: "a" }), page({ id: "b" })], ["a"]);
    act(() => { leaf.hook.result.current.handleIndent("b"); });
    expect(leaf.get("b")?.parent_section_id).toBeUndefined();
  });

  it("outdents to the grandparent, or to the top level", () => {
    const { hook, get } = setup([
      page({ id: "a" }),
      page({ id: "b", parent_section_id: "a" }),
      page({ id: "c", parent_section_id: "b" }),
    ]);
    act(() => { hook.result.current.handleOutdent("c"); });
    expect(get("c")?.parent_section_id).toBe("a");
    act(() => { hook.result.current.handleOutdent("b"); });
    expect(get("b")?.parent_section_id).toBeUndefined();
  });

  it("ignores outdent for a top-level row or an unknown id", () => {
    const { hook, get } = setup([page({ id: "a" })]);
    act(() => { hook.result.current.handleOutdent("a"); });
    act(() => { hook.result.current.handleOutdent("ghost"); });
    expect(get("a")?.parent_section_id).toBeUndefined();
  });
});

describe("handleDuplicate", () => {
  it("duplicates the node and opens the copy", () => {
    const { store, hook, setSelectedId } = setup([page({ id: "a" })]);
    act(() => { hook.result.current.handleDuplicate("a"); });
    const ids = (store.getState().page?.sections ?? []).map((s) => s.id);
    expect(ids).toHaveLength(2);
    const copyId = ids.find((id) => id !== "a");
    expect(setSelectedId).toHaveBeenCalledWith(copyId);
  });

  it("opens nothing when the source node does not exist", () => {
    const { hook, setSelectedId } = setup([page({ id: "a" })]);
    act(() => { hook.result.current.handleDuplicate("ghost"); });
    expect(setSelectedId).not.toHaveBeenCalled();
  });
});
