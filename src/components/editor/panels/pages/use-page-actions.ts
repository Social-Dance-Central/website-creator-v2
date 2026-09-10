/**
 * @file use-page-actions.ts
 * @description Row-action callbacks for PagesPanel's page-node tree: add,
 * select (+ sync the live preview), indent/outdent, and duplicate. Keeps a live
 * ref of the current tree/nodes so the memoized `SortablePageRow` callbacks stay
 * referentially stable through a drag frame while still reading fresh data.
 */
import { useCallback, useRef } from "react";
import { getIndentTargetId, getOutdentTarget } from "@/lib/editor/page-tree";
import { newPageNodeOverrides, type PageNodeKind } from "@/lib/page-nodes";
import { useUIStore } from "@/store";
import type { EditorStoreApi } from "@/store";
import type { Section } from "@/types";

export function usePageActions({
  storeApi,
  visibleTree,
  pageNodes,
  leafIds,
  setSelectedId,
}: {
  storeApi: EditorStoreApi;
  visibleTree: { node: Section; depth: number }[];
  pageNodes: Section[];
  /** Ids of rows that can never be a parent (leaf nodes, e.g. external links). */
  leafIds: ReadonlySet<string>;
  setSelectedId: (id: string | null) => void;
}) {
  const handleAddKind = useCallback(
    (kind: PageNodeKind) => {
      const label =
        kind === "page"
          ? "New page"
          : kind === "submenu"
            ? "New submenu"
            : kind === "external"
              ? "External link"
              : "Hidden page";
      storeApi.getState().addSection(
        "metadata" as Section["type"],
        undefined,
        newPageNodeOverrides(kind, { label, slug: "" }),
      );
    },
    [storeApi],
  );

  // Latest tree/nodes for the stable row callbacks below (so memoized rows keep a
  // stable `onSelect`/`onIndent`/`onOutdent` identity and don't re-render on every
  // drag frame).
  const treeRef = useRef(visibleTree);
  const nodesRef = useRef(pageNodes);
  const leafIdsRef = useRef(leafIds);
  treeRef.current = visibleTree;
  nodesRef.current = pageNodes;
  leafIdsRef.current = leafIds;

  // Open a page's detail and move the live preview to that page (if it owns a URL).
  const handleSelect = useCallback(
    (id: string) => {
      setSelectedId(id);
      const node = (storeApi.getState().page?.sections ?? []).find((s) => s.id === id);
      if (
        node?.page_slug &&
        (node.navigation_mode === "page" ||
          (node.navigation_mode === "hidden" && node.hidden_location === "page"))
      ) {
        useUIStore.getState().setPreviewSlug(node.page_slug);
      }
    },
    [storeApi, setSelectedId],
  );

  // Indent (→): nest under the previous sibling. Outdent (←): re-parent to grandparent.
  const handleIndent = useCallback(
    (id: string) => {
      const index = treeRef.current.findIndex((t) => t.node.id === id);
      const target = getIndentTargetId(treeRef.current, index, leafIdsRef.current);
      if (target) storeApi.getState().updateSection(id, { parent_section_id: target });
    },
    [storeApi],
  );
  const handleOutdent = useCallback(
    (id: string) => {
      const node = nodesRef.current.find((n) => n.id === id);
      if (!node) return;
      const res = getOutdentTarget(node, nodesRef.current);
      if (res) storeApi.getState().updateSection(id, { parent_section_id: res.parentId ?? undefined });
    },
    [storeApi],
  );

  // Duplicate a page (node + its assigned sections), then open the copy's detail view.
  // useCallback so memoized rows keep a stable prop identity through a drag.
  const handleDuplicate = useCallback(
    (id: string) => {
      const newId = storeApi.getState().duplicatePageNode(id);
      if (newId) handleSelect(newId);
    },
    [storeApi, handleSelect],
  );

  return { handleAddKind, handleSelect, handleIndent, handleOutdent, handleDuplicate };
}
