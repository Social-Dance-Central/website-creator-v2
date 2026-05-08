/**
 * @file index.tsx
 * @description Main SectionsEditor component - orchestrates section management
 */

import { useState, useCallback, useMemo, useEffect } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";
import { SectionImport, type ImportFormat } from "../../SectionImport";
import { SortableSectionCard } from "../../section-card";
import { SectionToolbar } from "./SectionToolbar";
import { renderSectionEditor } from "./SectionEditorRenderer";
import { ErrorBoundary } from "@/components/ui/error-boundary";
import { useSectionCRUD } from "./useSectionCRUD";
import { useSectionDragDrop } from "./useSectionDragDrop";
import { useEditorLanguage } from "@/contexts/EditorLanguageContext";
import {
  DndContext,
  closestCenter,
} from '@dnd-kit/core';
import {
  SortableContext,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';

import type { Section } from "@/types/page";
import type { SectionsEditorProps } from "./types";

export const SectionsEditor = ({ page, setPage, onExpandedSectionChange, onNavigateToPage, focusSectionId }: SectionsEditorProps) => {
  const [expandedSections, setExpandedSections] = useState<Set<number>>(new Set());
  const [importOpen, setImportOpen] = useState(false);
  const [importFormat, setImportFormat] = useState<ImportFormat>("csv");
  const [pageFilter, setPageFilter] = useState<string>("all");
  
  const { currentLanguage, isDefaultLanguage } = useEditorLanguage();

  const {
    sections,
    addSection,
    handleCSVImport,
    updateSection,
    removeSection,
    updateSectionContent,
    moveSection,
    duplicateSection,
  } = useSectionCRUD({ page, setPage, setExpandedSections });

  // Derive available page options from sections with their own page URL
  const pageOptions = useMemo(() => {
    return sections
      .filter((s: Section) =>
        (s.navigation_mode === "page" && s.page_slug) ||
        (s.navigation_mode === "hidden" && s.hidden_location === "page" && s.page_slug)
      )
      .map((s: Section) => ({ id: s.id, slug: s.page_slug!, label: s.label }));
  }, [sections]);

  // Reset filter if selected page no longer exists
  useEffect(() => {
    if (pageFilter !== "all" && pageFilter !== "main") {
      const stillExists = pageOptions.some(p => p.slug === pageFilter);
      if (!stillExists) {
        setPageFilter("all");
      }
    }
  }, [pageFilter, pageOptions]);

  // When a section is focused from the preview, ensure it's visible by resetting the filter
  useEffect(() => {
    if (focusSectionId == null || pageFilter === "all") return;

    // Check if the focused section is currently visible in filtered results
    const isVisible = filteredSections.some((s: Section) => s.id === focusSectionId);
    if (!isVisible) {
      setPageFilter("all");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only re-run when focusSectionId changes; including filteredSections/pageFilter would cause unwanted reset loops
  }, [focusSectionId]);

  // Filter sections based on selected page filter
  const filteredSections = useMemo(() => {
    if (pageFilter === "all") return sections;
    
    if (pageFilter === "main") {
      return sections.filter((s: Section) => 
        s.navigation_mode === "menu" || 
        s.navigation_mode === "submenu" ||
        (s.navigation_mode === "hidden" && (!s.hidden_location || s.hidden_location === "main"))
      );
    }
    
    // Filter by specific page slug
    const targetPage = pageOptions.find(p => p.slug === pageFilter);
    if (!targetPage) return sections;
    
    return sections.filter((s: Section) =>
      // The page section itself
      (s.navigation_mode === "page" && s.page_slug === pageFilter) ||
      // Hidden sections with their own page URL matching this filter
      (s.navigation_mode === "hidden" && s.hidden_location === "page" && s.page_slug === pageFilter) ||
      // Hidden sections attached to this page
      (s.navigation_mode === "hidden" && s.hidden_location === "parent" && s.hidden_parent_id === targetPage.id)
    );
  }, [sections, pageFilter, pageOptions]);

  // Derive whether all filtered sections are expanded
  const allExpanded = useMemo(() => {
    if (filteredSections.length === 0) return false;
    return filteredSections.every((s: Section) => expandedSections.has(s.id));
  }, [filteredSections, expandedSections]);

  // Toggle all sections expand/collapse
  const handleToggleExpandAll = useCallback(() => {
    if (allExpanded) {
      // Collapse all filtered sections
      setExpandedSections(prev => {
        const next = new Set(prev);
        filteredSections.forEach((s: Section) => next.delete(s.id));
        return next;
      });
      onExpandedSectionChange?.(null);
    } else {
      // Expand all filtered sections
      setExpandedSections(prev => {
        const next = new Set(prev);
        filteredSections.forEach((s: Section) => next.add(s.id));
        return next;
      });
    }
  }, [allExpanded, filteredSections, onExpandedSectionChange]);

  const {
    activeId,
    sensors,
    handleDragStart,
    handleDragEnd,
  } = useSectionDragDrop({ page, setPage });

  const toggleExpanded = useCallback((sectionId: number) => {
    const isCurrentlyExpanded = expandedSections.has(sectionId);

    setExpandedSections(prev => {
      const next = new Set(prev);
      if (isCurrentlyExpanded) {
        next.delete(sectionId);
      } else {
        next.add(sectionId);
      }
      return next;
    });

    onExpandedSectionChange?.(isCurrentlyExpanded ? null : sectionId);

    // Navigate preview when expanding a section that lives on a separate page
    if (!isCurrentlyExpanded && onNavigateToPage) {
      const section = sections.find(s => s.id === sectionId);
      if (section?.page_slug && (
        section.navigation_mode === "page" ||
        (section.navigation_mode === "hidden" && section.hidden_location === "page")
      )) {
        onNavigateToPage(section.page_slug);
      }
    }
  }, [expandedSections, onExpandedSectionChange, onNavigateToPage, sections]);

  const handleOpenImport = useCallback((format: ImportFormat) => {
    setImportFormat(format);
    setImportOpen(true);
  }, []);

  const sectionIds = sections.map((s: Section) => s.id);

  return (
    <div className="space-y-4">
      <SectionToolbar
        sections={sections}
        filteredCount={filteredSections.length}
        onAddSection={addSection}
        onOpenImport={handleOpenImport}
        pageFilter={pageFilter}
        onPageFilterChange={setPageFilter}
        pageOptions={pageOptions}
        allExpanded={allExpanded}
        onToggleExpandAll={handleToggleExpandAll}
      />

      <SectionImport
        open={importOpen}
        onOpenChange={setImportOpen}
        onImport={handleCSVImport}
        existingSectionCount={sections.length}
        format={importFormat}
      />

      {sections.length === 0 ? (
        <Card className="p-8 text-center">
          <p className="text-muted-foreground mb-4">No sections yet</p>
          <Button onClick={addSection} variant="outline">
            <Plus className="h-4 w-4 mr-2" />
            Create Your First Section
          </Button>
        </Card>
      ) : filteredSections.length === 0 ? (
        <Card className="p-6 text-center">
          <p className="text-muted-foreground">No sections match this filter</p>
        </Card>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
        >
          <SortableContext items={sectionIds} strategy={verticalListSortingStrategy}>
            <div className="space-y-3">
              {filteredSections.map((section: Section) => {
                // Find original index for the section
                const index = sections.findIndex((s: Section) => s.id === section.id);
                return (
                  <ErrorBoundary 
                    key={section.id}
                    fallbackMessage={`Section ${section.id} (${section.type}) crashed`}
                    resetKey={section.id}
                  >
                    <SortableSectionCard
                      section={section}
                      index={index}
                      isExpanded={expandedSections.has(section.id)}
                      onToggleExpanded={() => toggleExpanded(section.id)}
                      updateSection={updateSection}
                      updateSectionContent={updateSectionContent}
                      removeSection={removeSection}
                      renderSectionEditor={(sec: Section, idx: number) =>
                        renderSectionEditor({
                          section: sec,
                          index: idx,
                          sections,
                          updateSectionContent,
                          page,
                          setPage,
                          currentLanguage,
                          isDefaultLanguage,
                        })
                      }
                      allSections={sections}
                      page={page}
                      activeId={activeId}
                      moveSection={moveSection}
                      totalSections={sections.length}
                      duplicateSection={duplicateSection}
                      onNavigateToPage={onNavigateToPage}
                    />
                  </ErrorBoundary>
                );
              })}
            </div>
          </SortableContext>
        </DndContext>
      )}
    </div>
  );
};

// Re-export types
export type { SectionsEditorProps } from "./types";
