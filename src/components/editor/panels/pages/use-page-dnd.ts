/**
 * @file use-page-dnd.ts
 * @description Drag-and-drop state + handlers for PagesPanel's page-node tree:
 * live horizontal-offset re-nesting preview, and the on-drop resolution that
 * re-parents + re-slots the nav-visible tree (or positionally reorders the flat
 * hidden-pages list).
 */
import { useState } from "react";
import {
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
  type DragMoveEvent,
  type DragOverEvent,
} from "@dnd-kit/core";
import { computeDropOrder, getProjection, type FlatItem } from "@/lib/editor/page-tree";
import type { EditorStoreApi } from "@/store";

// Hoisted so the options object is a stable reference (a fresh inline object each
// render churns the sensor during the hot drag path).
const POINTER_SENSOR_OPTIONS = { activationConstraint: { distance: 5 } };

export function usePageDnd({
  storeApi,
  visibleIds,
  flatVisible,
  leafIds,
}: {
  storeApi: EditorStoreApi;
  visibleIds: string[];
  flatVisible: FlatItem[];
  /** Ids of rows that can never be a parent (leaf nodes, e.g. external links). */
  leafIds: ReadonlySet<string>;
}) {
  // Live drag state for horizontal-offset re-nesting (visible tree only).
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const [overDragId, setOverDragId] = useState<string | null>(null);
  const [dragOffsetX, setDragOffsetX] = useState(0);
  const projected =
    activeDragId && overDragId && visibleIds.includes(activeDragId)
      ? getProjection(flatVisible, activeDragId, overDragId, dragOffsetX, leafIds)
      : null;

  const sensors = useSensors(useSensor(PointerSensor, POINTER_SENSOR_OPTIONS));

  const resetDrag = () => {
    setActiveDragId(null);
    setOverDragId(null);
    setDragOffsetX(0);
  };
  const handleDragStart = (event: DragStartEvent) => {
    setActiveDragId(event.active.id as string);
    setOverDragId(event.active.id as string);
    setDragOffsetX(0);
  };
  const handleDragMove = (event: DragMoveEvent) => {
    setDragOffsetX(event.delta.x);
  };
  const handleDragOver = (event: DragOverEvent) => {
    // Keep the last row we were over when the pointer strays into empty space (e.g.
    // dragging far right to nest) so the projected-depth preview doesn't reset.
    const id = event.over?.id as string | undefined;
    if (id) setOverDragId(id);
  };

  // On drop: for the nav-visible tree, resolve the whole new tree (position + depth +
  // adoption) via computeDropOrder, then re-parent changed rows and re-slot the visible
  // ids into their new order (content + hidden rows keep their positions). Hidden pages
  // are a flat list — positional reorder only.
  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    const activeId = active.id as string;
    const overId = over?.id as string | undefined;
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
    sensors,
    resetDrag,
    handleDragStart,
    handleDragMove,
    handleDragOver,
    handleDragEnd,
  };
}
