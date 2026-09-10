/**
 * @file use-sections-dnd.ts
 * @description Drag-and-drop sensors + drop handler for SectionsPanel's LIST
 * view: a plain positional reorder against the full store section sequence.
 */
import { useCallback } from "react";
import { PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import type { EditorStoreApi } from "@/store";

export function useSectionsDnd(storeApi: EditorStoreApi) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { active, over } = event;
      if (!over || active.id === over.id) return;
      const ids = (storeApi.getState().page?.sections ?? []).map((s) => s.id);
      const from = ids.indexOf(active.id as string);
      const to = ids.indexOf(over.id as string);
      if (from === -1 || to === -1) return;
      const reordered = [...ids];
      reordered.splice(from, 1);
      reordered.splice(to, 0, active.id as string);
      storeApi.getState().reorderSections(reordered);
    },
    [storeApi],
  );

  return { sensors, handleDragEnd };
}
