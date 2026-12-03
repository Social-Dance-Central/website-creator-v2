/**
 * @file use-sections-dnd.ts
 * @description Drag-and-drop sensors + drop handler for SectionsPanel's LIST
 * view. Rows are grouped by the page they render on, so a drop does two things:
 * if the row landed in a DIFFERENT page's group it is re-assigned to that page
 * (Main or a page node), then it is positionally reordered against the full
 * store section sequence. Each group header is also a drop target
 * (`pageGroupDropId`), so a section can be moved onto an empty or collapsed page;
 * it lands first on that page.
 */
import { useCallback } from "react";
import { PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { getSectionAssignment, groupContentByPage, MAIN_PAGE_ID } from "@/lib/page-nodes";
import type { EditorStoreApi } from "@/store";
import type { Section } from "@/types";

const GROUP_DROP_PREFIX = "page-group:";

/** Droppable id of a page group's header (`groupKey` = "main" or a page node id). */
export function pageGroupDropId(groupKey: string): string {
  return `${GROUP_DROP_PREFIX}${groupKey}`;
}

/** The page (MAIN_PAGE_ID or a node id) a drop on `overId` lands in, or null. */
function dropTarget(overId: string, sections: Section[]): string | null {
  if (overId.startsWith(GROUP_DROP_PREFIX)) {
    const key = overId.slice(GROUP_DROP_PREFIX.length);
    return key === "main" ? MAIN_PAGE_ID : key;
  }
  const over = sections.find((s) => s.id === overId);
  return over ? getSectionAssignment(over).target : null;
}

export function useSectionsDnd(storeApi: EditorStoreApi) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { active, over } = event;
      if (!over || active.id === over.id) return;
      const activeId = String(active.id);
      const overId = String(over.id);
      const store = storeApi.getState();
      const sections = store.page?.sections ?? [];
      const dragged = sections.find((s) => s.id === activeId);
      const target = dropTarget(overId, sections);
      if (!dragged || target === null) return;

      // 1. Re-assign when the row was dropped into another page's group.
      if (getSectionAssignment(dragged).target !== target) {
        store.assignSectionToPage(activeId, target);
      }

      // 2. Reorder. A row drop takes that row's slot (plain sortable reorder); a
      //    header drop goes before the page's first other section, if it has one.
      const isHeaderDrop = overId.startsWith(GROUP_DROP_PREFIX);
      let anchorId: string | undefined = overId;
      if (isHeaderDrop) {
        const grouped = groupContentByPage(sections);
        const rows = target === MAIN_PAGE_ID ? grouped.main : (grouped.byNodeId.get(target) ?? []);
        anchorId = rows.find((s) => s.id !== activeId)?.id;
      }
      if (!anchorId) return;
      const ids = sections.map((s) => s.id);
      const from = ids.indexOf(activeId);
      const to = ids.indexOf(anchorId);
      if (from === -1 || to === -1) return;
      const reordered = [...ids];
      reordered.splice(from, 1);
      reordered.splice(isHeaderDrop ? reordered.indexOf(anchorId) : to, 0, activeId);
      store.reorderSections(reordered);
    },
    [storeApi],
  );

  return { sensors, handleDragEnd };
}
