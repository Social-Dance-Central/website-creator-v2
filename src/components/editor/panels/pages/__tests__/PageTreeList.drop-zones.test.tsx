/**
 * PageTreeList — the drop zone a list offers to a row dragged from the other list. It only shows
 * for a row that can take that list's kind, so it never invites a drop that would do nothing.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { closestCenter } from "@dnd-kit/core";
import { PageTreeList } from "../PageTreeList";
import type { usePageDnd } from "../use-page-dnd";
import { groupContentByPage, isPageNodeSection, pageListOf } from "@/lib/page-nodes";
import type { FlatItem } from "@/lib/editor/page-tree";
import type { EditorStoreApi } from "@/store";
import type { Section } from "@/types";

const node = (id: string, extra: Partial<Section> = {}) =>
  ({ id, type: "metadata", label: id, show: true, sort_order: 0, layout: "card", content: {}, navigation_mode: "page", page_slug: id, ...extra }) as Section;

const HIDE_HINT = "Drop here to hide it from the menu";

/** Render the list as PagesPanel does, with `activeDragId` as the row in hand. */
function renderList(sections: Section[], activeDragId: string | null) {
  const pageNodes = sections.filter(isPageNodeSection);
  const tree = pageNodes.filter((n) => pageListOf(n) === "tree");
  const hiddenNodes = pageNodes.filter((n) => pageListOf(n) === "hidden");
  const flatVisible: FlatItem[] = tree.map((n) => ({ id: n.id, depth: 0, parentId: null }));
  const dnd = {
    activeDragId, overDragId: null, dragOffsetX: 0, projected: null, listDrop: null,
    sensors: [], collisionDetection: closestCenter,
    resetDrag: vi.fn(), handleDragStart: vi.fn(), handleDragMove: vi.fn(), handleDragOver: vi.fn(), handleDragEnd: vi.fn(),
  } as unknown as ReturnType<typeof usePageDnd>;
  render(
    <PageTreeList
      storeApi={{ getState: () => ({}) } as unknown as EditorStoreApi}
      visibleTree={tree.map((n) => ({ node: n, depth: 0 }))}
      hiddenNodes={hiddenNodes}
      visibleIds={tree.map((n) => n.id)}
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
