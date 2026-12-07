/**
 * @file PageTreeList.tsx
 * @description The DndContext-wrapped page-node tree list: nav-visible tree +
 * hidden-pages list, each in their own <SortableContext>, plus the drag overlay
 * clone that follows the cursor. Pure render — all drag state/handlers come from
 * `usePageDnd`, all row-action callbacks from `usePageActions`. A row can also be
 * dropped on the other list (a row of it, or its title) to change its kind: the row
 * it would land beside shows an insertion line and the clone shows the new kind.
 */
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { hiddenPageSectionIds } from "@shared/page-visibility";
import {
  DndContext,
  DragOverlay,
  useDroppable,
} from "@dnd-kit/core";
import {
  SortableContext,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { ObjectRow } from "@/components/editor/shared/ObjectRow";
import { PanelNote } from "@/components/editor/shared/PanelNote";
import { cn } from "@/lib/utils";
import { getIndentTargetId, getOutdentTarget, type FlatItem } from "@/lib/editor/page-tree";
import { pageKindChoices, pageListOf, type GroupedContent, type PageList } from "@/lib/page-nodes";
import type { EditorStoreApi } from "@/store";
import type { Section } from "@/types";
import { levelTileFor, pageRowPresentation } from "./page-node-presentation";
import { SortablePageRow } from "./SortablePageRow";
import { PAGE_LIST_DROP_ID, type usePageDnd } from "./use-page-dnd";

/**
 * A list's title. While a row of the OTHER list is dragged (`accepts`) it is a drop
 * target: the row dropped on it joins this list as its first row. It stays a target
 * for a row that can't join (the drop is then refused), so that such a release is
 * never taken for a move inside the row's own list. `hint` invites the drop on a list
 * with no rows, which has nothing else to drop on.
 */
function ListTitle({
  list,
  title,
  hint,
  accepts,
  over,
}: {
  list: PageList;
  title: string;
  hint?: string;
  accepts: boolean;
  over: boolean;
}) {
  const { setNodeRef } = useDroppable({ id: PAGE_LIST_DROP_ID[list], disabled: !accepts });
  return (
    <div
      ref={setNodeRef}
      className={cn("mt-3 mb-1 rounded-chrome-sm", over && "bg-chrome-accent-bg ring-1 ring-chrome-accent")}
    >
      <div className="flex items-center gap-1.5 px-1.5">
        <span className="text-[11px] font-bold uppercase tracking-wider text-chrome-ink-3">{title}</span>
        <span className="ml-1 h-px flex-1 bg-chrome-line" />
      </div>
      {hint && <PanelNote className="px-1.5 py-1.5">{hint}</PanelNote>}
    </div>
  );
}

export function PageTreeList({
  storeApi,
  visibleTree,
  hiddenNodes,
  visibleIds,
  hiddenIds,
  flatVisible,
  pageNodes,
  leafIds,
  grouped,
  dnd,
  onSelect,
  onIndent,
  onOutdent,
  onDuplicate,
}: {
  storeApi: EditorStoreApi;
  visibleTree: { node: Section; depth: number }[];
  hiddenNodes: Section[];
  visibleIds: string[];
  hiddenIds: string[];
  flatVisible: FlatItem[];
  pageNodes: Section[];
  /** Ids of rows that can never be a parent (leaf nodes, e.g. external links). */
  leafIds: ReadonlySet<string>;
  grouped: GroupedContent;
  dnd: ReturnType<typeof usePageDnd>;
  onSelect: (id: string) => void;
  onIndent: (id: string) => void;
  onOutdent: (id: string) => void;
  onDuplicate: (id: string) => void;
}) {
  const { t } = useTranslation("editor");
  const { activeDragId, projected, listDrop, sensors, collisionDetection, resetDrag, handleDragStart, handleDragMove, handleDragOver, handleDragEnd } = dnd;
  // Pages left out of the published site: hidden, or nested under a hidden page.
  const offIds = useMemo(() => hiddenPageSectionIds(pageNodes), [pageNodes]);
  const active = activeDragId ? pageNodes.find((n) => n.id === activeDragId) : undefined;
  // The row in hand comes from the other list, and can take `list`'s kind (a legacy
  // submenu can't become a hidden page).
  const fromOther = (list: PageList) => !!active && pageListOf(active) !== list;
  const canJoin = (list: PageList) =>
    !!active && fromOther(list) && pageKindChoices(active).includes(list === "hidden" ? "hidden" : "page");
  // A list with no rows keeps its title so a row of the other list can be dropped on
  // it: the tree's whenever the site has none, the hidden list's only during a drag
  // that can land there (it is last, so it can appear without moving any row).
  const treeIsEmpty = !pageNodes.some((n) => pageListOf(n) === "tree");
  // The row that carries the insertion line. Dropped below a row of the tree, the
  // page lands after that row's nested rows, so the line goes under the last of them.
  const lineRowId = (() => {
    if (!listDrop?.overId || !listDrop.after || listDrop.list !== "tree") return listDrop?.overId;
    const at = visibleTree.findIndex((t) => t.node.id === listDrop.overId);
    const depth = visibleTree[at]?.depth ?? 0;
    let last = at;
    while ((visibleTree[last + 1]?.depth ?? -1) > depth) last++;
    return visibleTree[last]?.node.id;
  })();
  const edgeFor = (id: string) =>
    lineRowId === id ? (listDrop?.after ? ("after" as const) : ("before" as const)) : undefined;

  return (
    <>
      <DndContext
        sensors={sensors}
        collisionDetection={collisionDetection}
        onDragStart={handleDragStart}
        onDragMove={handleDragMove}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
        onDragCancel={resetDrag}
      >
        {(visibleTree.length > 0 || treeIsEmpty) && (
          <>
            <ListTitle
              list="tree"
              title={t("Pages & submenus")}
              hint={treeIsEmpty ? t("Drag a hidden page here to list it in the menu.") : undefined}
              accepts={fromOther("tree")}
              over={listDrop?.list === "tree" && listDrop.overId === undefined}
            />
            <SortableContext items={visibleIds} strategy={verticalListSortingStrategy}>
              <div className="flex flex-col gap-0.5">
                {visibleTree.map(({ node, depth }, i) => (
                  <SortablePageRow
                    key={node.id}
                    node={node}
                    depth={depth}
                    dragDepth={activeDragId === node.id ? projected?.depth : undefined}
                    dropEdge={edgeFor(node.id)}
                    colorByLevel
                    off={!node.show || offIds.has(node.id)}
                    canIndent={getIndentTargetId(visibleTree, i, leafIds) !== null}
                    canOutdent={getOutdentTarget(node, pageNodes) !== null}
                    attachedCount={(grouped.byNodeId.get(node.id) ?? []).length}
                    storeApi={storeApi}
                    onSelect={onSelect}
                    onIndent={onIndent}
                    onOutdent={onOutdent}
                    onDuplicate={onDuplicate}
                  />
                ))}
              </div>
            </SortableContext>
          </>
        )}
        {(hiddenNodes.length > 0 || canJoin("hidden")) && (
          <>
            <ListTitle
              list="hidden"
              title={t("Hidden pages")}
              hint={hiddenNodes.length === 0 ? t("Drop here to hide it from the menu") : undefined}
              accepts={fromOther("hidden")}
              over={listDrop?.list === "hidden" && listDrop.overId === undefined}
            />
            <SortableContext items={hiddenIds} strategy={verticalListSortingStrategy}>
              <div className="flex flex-col gap-0.5">
                {hiddenNodes.map((node) => (
                  <SortablePageRow
                    key={node.id}
                    node={node}
                    depth={0}
                    dropEdge={edgeFor(node.id)}
                    off={!node.show || offIds.has(node.id)}
                    attachedCount={(grouped.byNodeId.get(node.id) ?? []).length}
                    storeApi={storeApi}
                    onSelect={onSelect}
                    onDuplicate={onDuplicate}
                  />
                ))}
              </div>
            </SortableContext>
          </>
        )}
        {/* 1st shadow: the floating clone that follows the cursor (the row "in
            hand"), indented + colour-coded to the projected level so it reads the
            target depth. The 2nd shadow (predicted location) is the dashed in-list
            row. Over the other list it shows the kind and level the row would take.
            Rendered inline inside [data-editor] (no portal → --chrome-* and the
            depth ramp resolve). */}
        <DragOverlay dropAnimation={null}>
          {(() => {
            if (!active) return null;
            const depthOf = (id?: string) => flatVisible.find((f) => f.id === id)?.depth;
            // Over the other list: the level it will really take (the planner may keep it at the top).
            const overlayDepth = listDrop
              ? (listDrop.parentId ? (depthOf(listDrop.parentId) ?? -1) + 1 : 0)
              : visibleIds.includes(active.id)
                ? (projected?.depth ?? depthOf(active.id) ?? 0)
                : 0;
            const shown: Section = listDrop
              ? { ...active, navigation_mode: listDrop.kind, hidden_location: listDrop.kind === "hidden" ? "page" : undefined }
              : active;
            const { icon: OverlayIcon, meta, title } = pageRowPresentation(
              shown,
              (grouped.byNodeId.get(active.id) ?? []).length,
            );
            return (
              <ObjectRow
                icon={OverlayIcon}
                title={title}
                meta={meta}
                depth={overlayDepth}
                levelColor={levelTileFor(overlayDepth)}
                off={!active.show || offIds.has(active.id)}
                className="cursor-grabbing border-chrome-line-strong bg-chrome-surface shadow-lg"
              />
            );
          })()}
        </DragOverlay>
      </DndContext>
      <PanelNote className="mt-3 border-t border-chrome-line pt-2.5 text-chrome-ink-3/70">{t("Drag to reorder — sideways to nest — or use the indent arrows on each row")}</PanelNote>
    </>
  );
}
