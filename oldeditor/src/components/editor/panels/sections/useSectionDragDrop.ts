/**
 * @file useSectionDragDrop.ts
 * @description Hook for drag-and-drop functionality in sections editor
 */

import { useState, useCallback, useMemo } from "react";
import { useSensor, useSensors, PointerSensor, DragEndEvent, DragStartEvent } from "@dnd-kit/core";
import type { Page, Section } from "@/types/page";

interface UseSectionDragDropProps {
  page: Page;
  setPage: (page: Page) => void;
}

export function useSectionDragDrop({ page, setPage }: UseSectionDragDropProps) {
  const [activeId, setActiveId] = useState<number | null>(null);
  const sections = useMemo(() => page?.sections || [], [page?.sections]);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    })
  );

  const handleDragStart = useCallback((event: DragStartEvent) => {
    setActiveId(event.active.id as number);
  }, []);

  const handleDragEnd = useCallback((event: DragEndEvent) => {
    const { active, over } = event;
    setActiveId(null);
    
    if (!over) return;

    // Check if dropped on a nest target
    if (over.data.current?.type === 'nest-target') {
      const parentId = over.data.current.parentId;
      const childIndex = sections.findIndex((s: Section) => s.id === active.id);
      const parentSection = sections.find((s: Section) => s.id === parentId);
      
      if (childIndex !== -1 && parentSection) {
        const updatedSections = [...sections];
        const childSection = { ...updatedSections[childIndex] };
        
        // Determine relationship type based on parent's navigation mode
        if (parentSection.navigation_mode === "page") {
          // Hidden section on parent page
          childSection.navigation_mode = "hidden";
          childSection.hidden_location = "parent";
          childSection.hidden_parent_id = parentId;
          childSection.parent_section_id = undefined;
        } else {
          // Submenu under menu item
          childSection.navigation_mode = "submenu";
          childSection.parent_section_id = parentId;
          childSection.hidden_location = undefined;
          childSection.hidden_parent_id = undefined;
        }
        
        updatedSections[childIndex] = childSection;
        setPage({ ...page, sections: updatedSections });
      }
      return;
    }

    // Normal reordering - move parent AND children together
    if (active.id !== over.id) {
      // Find all children of the dragged section
      const childIds = sections
        .filter((s: Section) => s.parent_section_id === active.id || s.hidden_parent_id === active.id)
        .map((s: Section) => s.id);
      
      // Group IDs: parent + all children
      const groupIds = new Set([active.id, ...childIds]);
      
      // Separate sections into "to move" and "remaining"
      const sectionsToMove = sections.filter((s: Section) => groupIds.has(s.id));
      const remainingSections = sections.filter((s: Section) => !groupIds.has(s.id));
      
      // Find where to insert (position of drop target in remaining)
      const overIndex = remainingSections.findIndex((s: Section) => s.id === over.id);
      const insertAt = overIndex === -1 ? remainingSections.length : overIndex;
      
      // Reassemble: remaining before + group + remaining after
      const reorderedSections = [
        ...remainingSections.slice(0, insertAt),
        ...sectionsToMove,
        ...remainingSections.slice(insertAt)
      ];
      
      // Update sort_order for all
      reorderedSections.forEach((section: Section, i: number) => {
        section.sort_order = i;
      });
      
      setPage({ ...page, sections: reorderedSections });
    }
  }, [page, sections, setPage]);

  return {
    activeId,
    sensors,
    handleDragStart,
    handleDragEnd,
  };
}
