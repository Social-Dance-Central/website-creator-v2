/**
 * @file use-page-tree.ts
 * @description Store subscription + derived page-node tree/grouping for
 * PagesPanel: the nav-visible tree, the flat hidden-pages list, and the
 * flattened `FlatItem[]` view used to project drag re-nesting.
 */
import { useMemo } from "react";
import { useStore } from "zustand";
import { isPageNodeSection, pageNodeKind, groupContentByPage } from "@/lib/page-nodes";
import { orderTree, type FlatItem } from "@/lib/editor/page-tree";
import type { EditorStore, EditorStoreApi } from "@/store";
import type { Section } from "@/types";

// Module-level so the selectors are stable identities, and so the "no sections"
// case returns the SAME array every time — a fresh `[]` in a selector is a new
// snapshot on every check and makes useSyncExternalStore loop forever.
const EMPTY_SECTIONS: Section[] = [];
/** Select the page currently being edited. */
const selectPage = (s: EditorStore) => s.page;
/** Select the page's sections, falling back to the shared EMPTY_SECTIONS identity. */
const selectSections = (s: EditorStore) => s.page?.sections ?? EMPTY_SECTIONS;

export function usePageTree(storeApi: EditorStoreApi, query: string) {
  const page = useStore(storeApi, selectPage);
  const sections = useStore(storeApi, selectSections);

  const pageNodes = useMemo(
    () => sections.filter(isPageNodeSection).sort((a, b) => a.sort_order - b.sort_order),
    [sections],
  );
  const grouped = useMemo(() => groupContentByPage(sections), [sections]);
  // Filter the page-node list by page URL and title (both keys).
  const q = query.trim().toLowerCase();
  const filteredPageNodes = useMemo(
    () =>
      q
        ? pageNodes.filter(
            (n) =>
              (n.page_slug ?? "").toLowerCase().includes(q) ||
              n.label.toLowerCase().includes(q),
          )
        : pageNodes,
    [pageNodes, q],
  );
  // Nav-visible pages/submenus (ordered as a tree) vs. standalone hidden pages.
  const visibleTree = useMemo(
    () => orderTree(filteredPageNodes.filter((n) => pageNodeKind(n) !== "hidden")),
    [filteredPageNodes],
  );
  const hiddenNodes = useMemo(
    () => filteredPageNodes.filter((n) => pageNodeKind(n) === "hidden"),
    [filteredPageNodes],
  );
  const visibleIds = useMemo(() => visibleTree.map((t) => t.node.id), [visibleTree]);
  const hiddenIds = useMemo(() => hiddenNodes.map((n) => n.id), [hiddenNodes]);
  // Flattened view of the nav-visible tree, used to project drag re-nesting.
  const flatVisible = useMemo<FlatItem[]>(
    () =>
      visibleTree.map((t) => ({
        id: t.node.id,
        depth: t.depth,
        parentId: t.depth > 0 ? (t.node.parent_section_id ?? null) : null,
      })),
    [visibleTree],
  );
  // Rows that can never be a parent (external links are leaf nav items). Passed to
  // the drag/indent tree helpers so nothing can be nested under an external link —
  // the Select "Nest under" picker already excludes them via getParentCandidates.
  const leafIds = useMemo(
    () => new Set(visibleTree.filter((t) => pageNodeKind(t.node) === "external").map((t) => t.node.id)),
    [visibleTree],
  );

  return {
    page,
    sections,
    pageNodes,
    grouped,
    filteredPageNodes,
    visibleTree,
    hiddenNodes,
    visibleIds,
    hiddenIds,
    flatVisible,
    leafIds,
  };
}
