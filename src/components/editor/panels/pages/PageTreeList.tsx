/**
 * @file PageTreeList.tsx
 * @description The DndContext-wrapped page-node tree list: nav-visible tree +
 * hidden-pages list, each in their own <SortableContext>, plus the drag overlay
 * clone that follows the cursor. Pure render — all drag state/handlers come from
 * `usePageDnd`, all row-action callbacks from `usePageActions`.
 */
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { hiddenPageSectionIds } from "@shared/page-visibility";
import {
  DndContext,
  DragOverlay,
  closestCenter,
} from "@dnd-kit/core";
import {
  SortableContext,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { ObjectRow } from "@/components/editor/shared/ObjectRow";
import { PanelNote } from "@/components/editor/shared/PanelNote";
import { getIndentTargetId, getOutdentTarget, type FlatItem } from "@/lib/editor/page-tree";
import type { GroupedContent } from "@/lib/page-nodes";
import type { EditorStoreApi } from "@/store";
import type { Section } from "@/types";
import { levelTileFor, pageRowPresentation } from "./page-node-presentation";
import { SortablePageRow } from "./SortablePageRow";
import type { usePageDnd } from "./use-page-dnd";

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
  const { activeDragId, projected, sensors, resetDrag, handleDragStart, handleDragMove, handleDragOver, handleDragEnd } = dnd;
  // Pages left out of the published site: hidden, or nested under a hidden page.
  const offIds = useMemo(() => hiddenPageSectionIds(pageNodes), [pageNodes]);

  return (
    <>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={handleDragStart}
        onDragMove={handleDragMove}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
        onDragCancel={resetDrag}
      >
        {visibleTree.length > 0 && (
          <>
            <div className="mt-3 mb-1 flex items-center gap-1.5 px-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-chrome-ink-3">
                {t("Pages & submenus")}
              </span>
              <span className="ml-1 h-px flex-1 bg-chrome-line" />
            </div>
            <SortableContext items={visibleIds} strategy={verticalListSortingStrategy}>
              <div className="flex flex-col gap-0.5">
                {visibleTree.map(({ node, depth }, i) => (
                  <SortablePageRow
                    key={node.id}
                    node={node}
                    depth={depth}
                    dragDepth={activeDragId === node.id ? projected?.depth : undefined}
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
        {hiddenNodes.length > 0 && (
          <>
            <div className="mt-3 mb-1 flex items-center gap-1.5 px-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-chrome-ink-3">
                {t("Hidden pages")}
              </span>
              <span className="ml-1 h-px flex-1 bg-chrome-line" />
            </div>
            <SortableContext items={hiddenIds} strategy={verticalListSortingStrategy}>
              <div className="flex flex-col gap-0.5">
                {hiddenNodes.map((node) => (
                  <SortablePageRow
                    key={node.id}
                    node={node}
                    depth={0}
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
            row. Rendered inline inside [data-editor] (no portal → --chrome-* and the
            depth ramp resolve). */}
        <DragOverlay dropAnimation={null}>
          {(() => {
            const active = activeDragId
              ? pageNodes.find((n) => n.id === activeDragId)
              : undefined;
            if (!active) return null;
            const overlayDepth = visibleIds.includes(active.id)
              ? (projected?.depth ??
                 flatVisible.find((f) => f.id === active.id)?.depth ??
                 0)
              : 0;
            const { icon: OverlayIcon, meta, title } = pageRowPresentation(
              active,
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
