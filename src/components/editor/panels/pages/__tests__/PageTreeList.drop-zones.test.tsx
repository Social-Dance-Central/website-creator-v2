/**
 * PageTreeList — what a list shows a row dragged from the other list: its drop zone, only for a row
 * that can take that list's kind (never an invitation to a drop that would do nothing), and the
 * insertion line, drawn where the row will really land.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { closestCenter } from "@dnd-kit/core";
import { PageTreeList } from "../PageTreeList";
import type { usePageDnd } from "../use-page-dnd";
import { groupContentByPage, isPageNodeSection, pageListOf } from "@/lib/page-nodes";
import { orderTree, type FlatItem } from "@/lib/editor/page-tree";
import type { EditorStoreApi } from "@/store";
import type { Section } from "@/types";

const node = (id: string, extra: Partial<Section> = {}) =>
  ({ id, type: "metadata", label: id, show: true, sort_order: 0, layout: "card", content: {}, navigation_mode: "page", page_slug: id, ...extra }) as Section;

const HIDE_HINT = "Drop here to hide it from the menu";

type ListDrop = ReturnType<typeof usePageDnd>["listDrop"];

/** Render the list as PagesPanel does, with `activeDragId` as the row in hand. */
function renderList(sections: Section[], activeDragId: string | null, listDrop: ListDrop = null) {
  const pageNodes = sections.filter(isPageNodeSection);
  const tree = orderTree(pageNodes.filter((n) => pageListOf(n) === "tree"));
  const hiddenNodes = pageNodes.filter((n) => pageListOf(n) === "hidden");
  const flatVisible: FlatItem[] = tree.map((t) => ({ id: t.node.id, depth: t.depth, parentId: t.depth > 0 ? (t.node.parent_section_id ?? null) : null }));
  const dnd = {
    activeDragId, overDragId: null, dragOffsetX: 0, projected: null, listDrop,
    sensors: [], collisionDetection: closestCenter,
    resetDrag: vi.fn(), handleDragStart: vi.fn(), handleDragMove: vi.fn(), handleDragOver: vi.fn(), handleDragEnd: vi.fn(),
  } as unknown as ReturnType<typeof usePageDnd>;
  render(
    <PageTreeList
      storeApi={{ getState: () => ({}) } as unknown as EditorStoreApi}
      visibleTree={tree}
      hiddenNodes={hiddenNodes}
      visibleIds={tree.map((t) => t.node.id)}
      hiddenIds={hiddenNodes.map((n) => n.id)}
      flatVisible={flatVisible}
      pageNodes={pageNodes}
      leafIds={new Set()}
      grouped={groupContentByPage(sections)}
      dnd={dnd}
      onSelect={vi.fn()}
      onIndent={vi.fn()}
      onOutdent={vi.fn()}
      onDuplicate={vi.fn()}
    />,
  );
}

describe("PageTreeList — drop zone on the other list", () => {
  const legacySubmenu = node("salsa", { type: "about", navigation_mode: "submenu", page_slug: undefined, parent_section_id: "info" } as Partial<Section>);

  it("offers Hidden pages to a page being dragged when the site has no hidden page yet", () => {
    renderList([node("info"), node("venue")], "venue");
    expect(screen.getByText("Hidden pages")).toBeInTheDocument();
    expect(screen.getByText(HIDE_HINT)).toBeInTheDocument();
  });

  it("does not offer it to a row that can't become a hidden page (a legacy submenu)", () => {
    renderList([node("info"), legacySubmenu], "salsa");
    expect(screen.queryByText("Hidden pages")).not.toBeInTheDocument();
    expect(screen.queryByText(HIDE_HINT)).not.toBeInTheDocument();
  });

  it("shows no drop zone when nothing is dragged", () => {
    renderList([node("info"), node("venue")], null);
    expect(screen.queryByText("Hidden pages")).not.toBeInTheDocument();
  });
});

describe("PageTreeList — insertion line for a row of the other list", () => {
  // Info has Venue and FAQ nested under it; Tickets follows at the top level. Promo is hidden.
  const site = [
    node("info", { sort_order: 0 }),
    node("venue", { sort_order: 1, parent_section_id: "info" }),
    node("faq", { sort_order: 2, parent_section_id: "info" }),
    node("tickets", { sort_order: 3 }),
    node("promo", { sort_order: 4, navigation_mode: "hidden", hidden_location: "page" }),
  ];
  /** The label of the row that carries the line above (`before`) or below (`after`) it. */
  const lineRow = (edge: "before" | "after") => {
    const sign = edge === "before" ? "-" : "";
    const marked = [...document.querySelectorAll("div")].filter((d) => d.className.includes(`shadow-[0_${sign}2px_0_0`));
    expect(marked).toHaveLength(1);
    return marked[0]?.textContent;
  };

  it("draws it above the row the page is dropped above", () => {
    renderList(site, "promo", { list: "tree", overId: "faq", after: false, kind: "page", parentId: "info" });
    expect(lineRow("before")).toMatch(/^faq/);
  });

  it("draws it under the last nested row when the page is dropped below a row that has nested rows", () => {
    // Below Info the page lands beside Info, so after Venue and FAQ: that is where the line is.
    renderList(site, "promo", { list: "tree", overId: "info", after: true, kind: "page", parentId: undefined });
    expect(lineRow("after")).toMatch(/^faq/);
  });

  it("draws it under the row itself when that row has nothing nested", () => {
    renderList(site, "promo", { list: "tree", overId: "venue", after: true, kind: "page", parentId: "info" });
    expect(lineRow("after")).toMatch(/^venue/);
  });
});
