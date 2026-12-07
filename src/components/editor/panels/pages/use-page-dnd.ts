/**
 * @file use-page-dnd.ts
 * @description Drag-and-drop state + handlers for PagesPanel's page-node tree:
 * live horizontal-offset re-nesting preview, and the on-drop resolution that
 * re-parents + re-slots the nav-visible tree (or positionally reorders the flat
 * hidden-pages list). A row dropped on the OTHER list changes kind in the same
 * edit: a hidden page joins the menu as a sub-page, a row of the tree becomes a
 * hidden page (`planPageListDrop`). That only happens when the pointer is on the
 * other list (an "aimed" collision, see `collisionDetection`).
 */
import { useState } from "react";
import {
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
  type DragMoveEvent,
  type DragOverEvent,
  type DroppableContainer,
} from "@dnd-kit/core";
import { computeDropOrder, getProjection, type FlatItem } from "@/lib/editor/page-tree";
import { planPageListDrop, type PageList } from "@/lib/page-nodes";
import type { EditorStoreApi } from "@/store";
import { notifyPagesMovedUp } from "./page-node-presentation";

// Hoisted so the options object is a stable reference (a fresh inline object each
// render churns the sensor during the hot drag path).
const POINTER_SENSOR_OPTIONS = { activationConstraint: { distance: 5 } };

/** Droppable ids of the two lists' titles: a row of the other list dropped there goes first. */
export const PAGE_LIST_DROP_ID: Record<PageList, string> = {
  tree: "__page-list-tree__",
  hidden: "__page-list-hidden__",
};

/** The row or title of the other list the pointer is on, and the side of it the dragged row is. */
interface Aim {
  id: string;
  /** The dragged row's middle is below the middle of that row. */
  below: boolean;
}

/** The aimed collision of a drag event (see `collisionDetection`), or null. */
function aimOf(event: DragMoveEvent | DragOverEvent | DragEndEvent): Aim | null {
  const collision = event.collisions?.[0];
  if (collision?.data?.aimed !== true) return null;
  const dragged = event.active.rect.current.translated;
  const target = (collision.data.droppableContainer as DroppableContainer | undefined)?.rect.current;
  const below = !!dragged && !!target && dragged.top + dragged.height / 2 > target.top + target.height / 2;
  return { id: String(collision.id), below };
}

export function usePageDnd({
  storeApi,
  visibleIds,
  hiddenIds,
  flatVisible,
  leafIds,
}: {
  storeApi: EditorStoreApi;
  visibleIds: string[];
  hiddenIds: string[];
  flatVisible: FlatItem[];
  /** Ids of rows that can never be a parent (leaf nodes, e.g. external links). */
  leafIds: ReadonlySet<string>;
}) {
  // Live drag state for horizontal-offset re-nesting (visible tree only).
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const [overDragId, setOverDragId] = useState<string | null>(null);
  const [dragOffsetX, setDragOffsetX] = useState(0);
  // The row or title of the other list the pointer is on, if any.
  const [aim, setAim] = useState<Aim | null>(null);
  const projected =
    activeDragId && overDragId && visibleIds.includes(activeDragId)
      ? getProjection(flatVisible, activeDragId, overDragId, dragOffsetX, leafIds)
      : null;

  // The list a row id, or a list title's droppable id, belongs to.
  const listOf = (id: string): PageList | null =>
    visibleIds.includes(id) ? "tree" : hiddenIds.includes(id) ? "hidden" : null;
  const titleOf = (id: string) =>
    (Object.keys(PAGE_LIST_DROP_ID) as PageList[]).find((list) => PAGE_LIST_DROP_ID[list] === id);

  // The nearest row wins, as it always did, with one addition: a collision is marked
  // `aimed` when the pointer is ON the other list (one of its rows or its title, or
  // the gap between two of its rows). Only an aimed collision may change a page's
  // kind; a row of the other list that is merely the nearest thing to wherever the
  // row was let go does nothing. "On it" is what the browser has under the pointer,
  // not the row's rectangle: a row scrolled out of the sidebar keeps its rectangle
  // (over the tabs, say) but is not there.
  const collisionDetection: CollisionDetection = (args) => {
    const from = listOf(String(args.active.id));
    const pointer = args.pointerCoordinates;
    if (from && pointer) {
      const hit = document.elementsFromPoint(pointer.x, pointer.y);
      const otherRows: typeof args.droppableContainers = [];
      const under: typeof args.droppableContainers = [];
      let inGap = false;
      for (const container of args.droppableContainers) {
        const id = String(container.id);
        const title = titleOf(id);
        const list = title ?? listOf(id);
        const node = container.node.current;
        if (!list || list === from || !node) continue;
        if (!title) otherRows.push(container);
        if (hit.some((element) => node.contains(element))) under.push(container);
        // Between two rows the pointer is on the element that holds them.
        else if (!title && node.parentElement && hit.includes(node.parentElement)) inGap = true;
      }
      const aimedAt = under.length > 0 ? under : inGap ? otherRows : [];
      if (aimedAt.length > 0) {
        return closestCenter({ ...args, droppableContainers: aimedAt })
          .map((collision) => ({ ...collision, data: { ...collision.data, aimed: true } }));
      }
    }
    return closestCenter(args);
  };

  // The OTHER list's row (or title) with id `overId`, for the row `activeId`.
  const otherListTarget = (activeId: string | null, overId: string | null | undefined) => {
    const from = activeId ? listOf(activeId) : null;
    if (!from || !overId) return null;
    const title = titleOf(overId);
    const list = title ?? listOf(overId);
    return list && list !== from ? { list, overId: title ? undefined : overId } : null;
  };
  const planListDrop = (activeId: string, target: { list: PageList; overId?: string }, after: boolean) => {
    const sections = storeApi.getState().page?.sections ?? [];
    const node = sections.find((s) => s.id === activeId);
    // The row's parent as the tree shows it: a filtered-out or hidden parent leaves it at the top level.
    const over = target.overId
      ? { id: target.overId, after, parentId: flatVisible.find((f) => f.id === target.overId)?.parentId }
      : undefined;
    const drop = node ? planPageListDrop(node, target.list, sections, over) : null;
    return drop ? { sections, drop } : null;
  };
  const listTarget = aim ? otherListTarget(activeDragId, aim.id) : null;
  const listPlan = activeDragId && aim && listTarget ? planListDrop(activeDragId, listTarget, aim.below) : null;
  /** What releasing the row does while the pointer is on the other list; null when it can't change kind. */
  const listDrop =
    aim && listTarget && listPlan
      ? { ...listTarget, after: aim.below, kind: listPlan.drop.kind, parentId: listPlan.drop.parentId }
      : null;

  const sensors = useSensors(useSensor(PointerSensor, POINTER_SENSOR_OPTIONS));

  // Keep the same object while nothing changed, so a pointer move alone re-renders nothing more.
  const trackAim = (event: DragMoveEvent | DragOverEvent) => {
    const next = aimOf(event);
    setAim((current) => (current?.id === next?.id && current?.below === next?.below ? current : next));
  };
  const resetDrag = () => {
    setActiveDragId(null);
    setOverDragId(null);
    setDragOffsetX(0);
    setAim(null);
  };
  const handleDragStart = (event: DragStartEvent) => {
    setActiveDragId(event.active.id as string);
    setOverDragId(event.active.id as string);
    setDragOffsetX(0);
  };
  const handleDragMove = (event: DragMoveEvent) => {
    setDragOffsetX(event.delta.x);
    trackAim(event);
  };
  const handleDragOver = (event: DragOverEvent) => {
    trackAim(event);
    // Keep the last row we were over when the pointer strays into empty space (e.g.
    // dragging far right to nest) so the projected-depth preview doesn't reset.
    const id = event.over?.id as string | undefined;
    if (id) setOverDragId(id);
  };

  // On drop: for the nav-visible tree, resolve the whole new tree (position + depth +
  // adoption) via computeDropOrder, then re-parent changed rows and re-slot the visible
  // ids into their new order (content + hidden rows keep their positions). Hidden pages
  // are a flat list — positional reorder only. A drop aimed at the other list changes
  // the row's kind and places it there, as one edit.
  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    const activeId = active.id as string;
    const overId = over?.id as string | undefined;
    const aimed = aimOf(event);
    const target = aimed ? otherListTarget(activeId, aimed.id) : null;
    if (aimed && target) {
      const planned = planListDrop(activeId, target, aimed.below);
      resetDrag();
      if (!planned) return; // this row can't change kind there (a legacy submenu, say)
      const { sections, drop } = planned;
      storeApi.getState().changePageNodeKind(activeId, drop.kind, { parentId: drop.parentId, after: drop.after });
      notifyPagesMovedUp(sections, drop.movedUpIds);
      return;
    }
    // The nearest row is in the other list, but the pointer was not on it: nothing happens.
    if (otherListTarget(activeId, overId)) {
      resetDrag();
      return;
    }
    const isVisible = visibleIds.includes(activeId);
    // Capture now — resetDrag clears the state computeDropOrder derives from.
    const newFlat =
      isVisible && overId
        ? computeDropOrder(flatVisible, activeId, overId, dragOffsetX, leafIds)
        : null;
    resetDrag();
    if (!overId) return;

    if (isVisible) {
      if (!newFlat) return; // invalid drop (e.g. onto the row's own descendant)
      // 1) Re-parent every row whose parent changed (this is where adoption lands).
      const byId = new Map((storeApi.getState().page?.sections ?? []).map((s) => [s.id, s]));
      for (const it of newFlat) {
        const cur = byId.get(it.id);
        const next = it.parentId ?? undefined;
        if (cur && (cur.parent_section_id ?? undefined) !== next) {
          storeApi.getState().updateSection(it.id, { parent_section_id: next });
        }
      }
      // 2) Re-slot the visible ids into their new render order; content + hidden rows
      //    stay in their existing slots.
      const queue = newFlat.map((f) => f.id);
      const visibleSet = new Set(queue);
      let qi = 0;
      const fullOrder = (storeApi.getState().page?.sections ?? []).map((s) =>
        visibleSet.has(s.id) ? (queue[qi++] as string) : s.id,
      );
      storeApi.getState().reorderSections(fullOrder);
      return;
    }

    // Hidden pages (flat list) — positional reorder only, no re-nesting.
    if (activeId !== overId) {
      const ids = (storeApi.getState().page?.sections ?? []).map((s) => s.id);
      const from = ids.indexOf(activeId);
      const to = ids.indexOf(overId);
      if (from === -1 || to === -1) return;
      const reordered = [...ids];
      reordered.splice(from, 1);
      reordered.splice(to, 0, activeId);
      storeApi.getState().reorderSections(reordered);
    }
  };

  return {
    activeDragId,
    overDragId,
    dragOffsetX,
    projected,
    listDrop,
    sensors,
    collisionDetection,
    resetDrag,
    handleDragStart,
    handleDragMove,
    handleDragOver,
    handleDragEnd,
  };
}
