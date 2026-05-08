/**
 * @file index.tsx
 * @description Main SortableSectionCard component - orchestrates section card UI
 */

import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { GripVertical, ChevronUp, ChevronDown, EyeOff, ExternalLink } from "lucide-react";
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { cn } from "@/lib/public/utils";
import { DropZone } from "../DropZone";
import { NavigationModeSelector } from "../NavigationModeSelector";
import { ParentRelationshipBadge } from "./ParentRelationshipBadge";
import { SectionCardHeader } from "./SectionCardHeader";
import { SectionSelectors } from "./SectionSelectors";
import { SectionContentEditor } from "./SectionContentEditor";
import type { SortableSectionCardProps, ParentInfo } from "./types";

export const SortableSectionCard = ({
  section,
  index,
  isExpanded,
  onToggleExpanded,
  updateSection,
  updateSectionContent: _updateSectionContent,
  removeSection,
  renderSectionEditor,
  allSections = [],
  activeId = null,
  page,
  moveSection,
  totalSections = 0,
  duplicateSection,
  onNavigateToPage,
}: SortableSectionCardProps) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: section.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  const isSubmenuChild = section.navigation_mode === "submenu" && section.parent_section_id;
  const isHiddenOnParent = section.navigation_mode === "hidden" && section.hidden_location === "parent" && section.hidden_parent_id;
  const isHiddenOnPage = section.navigation_mode === "hidden" && section.hidden_location === "page" && !!section.page_slug;
  const isChildSection = isSubmenuChild || isHiddenOnParent;

  const getParentInfo = (): ParentInfo | null => {
    if (isSubmenuChild) {
      const parent = allSections.find(s => s.id === section.parent_section_id);
      return { type: "submenu", label: parent?.label || "Unknown" };
    }
    if (isHiddenOnParent) {
      const parent = allSections.find(s => s.id === section.hidden_parent_id);
      return { type: "hidden", label: parent?.label, slug: parent?.page_slug };
    }
    return null;
  };

  const parentInfo = getParentInfo();

  // Count children nested under this section
  const childCount = allSections.filter(s => 
    s.parent_section_id === section.id || s.hidden_parent_id === section.id
  ).length;

  const canBeParent = !isChildSection && 
    ((section.navigation_mode || "menu") === "menu" || section.navigation_mode === "page");

  const handleRemoveParent = () => {
    updateSection(index, {
      navigation_mode: "menu",
      parent_section_id: undefined,
      hidden_location: undefined,
      hidden_parent_id: undefined,
    });
  };

  return (
    <Card 
      ref={setNodeRef} 
      style={style} 
      data-section-id={section.id}
      className={cn(
        "p-3 sm:p-4 transition-all",
        !section.show && "opacity-60",
        isDragging && "shadow-lg ring-2 ring-primary/20",
        isChildSection && "ml-3 sm:ml-6 border-l-4",
        isSubmenuChild && "border-l-blue-500",
        isHiddenOnParent && "border-l-purple-500",
        isHiddenOnPage && "border-l-4 border-l-amber-500"
      )}
    >
      <div className="flex items-start gap-2 sm:gap-3">
        {/* Reorder Controls */}
        <div className="flex flex-col items-center gap-0 mt-1">
          {/* Move Up Button */}
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6 p-0 text-muted-foreground hover:text-foreground disabled:opacity-30"
            onClick={() => moveSection?.(index, 'up')}
            disabled={index === 0}
            aria-label="Move section up"
          >
            <ChevronUp className="h-4 w-4" />
          </Button>
          
          {/* Drag Handle */}
          <div 
            className="cursor-grab active:cursor-grabbing touch-none p-0.5"
            {...attributes}
            {...listeners}
          >
            <GripVertical className="h-5 w-5 text-muted-foreground" />
          </div>
          
          {/* Move Down Button */}
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6 p-0 text-muted-foreground hover:text-foreground disabled:opacity-30"
            onClick={() => moveSection?.(index, 'down')}
            disabled={index === totalSections - 1}
            aria-label="Move section down"
          >
            <ChevronDown className="h-4 w-4" />
          </Button>
        </div>
        
        <div className="flex-1 space-y-3 min-w-0">
          {/* Parent Relationship Indicator */}
          {parentInfo && (
            <ParentRelationshipBadge
              parentInfo={parentInfo}
              onRemoveParent={handleRemoveParent}
            />
          )}

          {/* Hidden Page Indicator */}
          {isHiddenOnPage && (
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 text-xs px-2 py-1 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                <EyeOff className="h-3 w-3" />
                Hidden page: /{section.page_slug}
              </span>
              {onNavigateToPage && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 text-xs px-2 text-amber-700 hover:text-amber-900 hover:bg-amber-50"
                  onClick={() => onNavigateToPage(section.page_slug!)}
                >
                  <ExternalLink className="h-3 w-3 mr-1" />
                  Preview
                </Button>
              )}
            </div>
          )}

          {/* Header with Icon and Label */}
          <SectionCardHeader
            section={section}
            index={index}
            childCount={childCount}
            updateSection={updateSection}
            removeSection={removeSection}
            duplicateSection={duplicateSection}
            page={page}
          />
          
          {/* Type and Layout Selectors */}
          <SectionSelectors
            section={section}
            index={index}
            updateSection={updateSection}
          />

          {/* Navigation Mode Selector */}
          <NavigationModeSelector
            section={section}
            index={index}
            allSections={allSections}
            updateSection={updateSection}
          />

          {/* Collapsible Content & Background Editors */}
          <SectionContentEditor
            section={section}
            index={index}
            isExpanded={isExpanded}
            onToggleExpanded={onToggleExpanded}
            updateSection={updateSection}
            renderSectionEditor={renderSectionEditor}
            page={page}
          />
        </div>
      </div>

      <DropZone
        sectionId={section.id}
        label={section.label}
        isValidTarget={canBeParent}
        activeId={activeId}
      />
    </Card>
  );
};

// Re-export types and components
export type { SortableSectionCardProps, ParentInfo } from "./types";
export { ParentRelationshipBadge } from "./ParentRelationshipBadge";
export { SectionCardHeader } from "./SectionCardHeader";
export { SectionSelectors } from "./SectionSelectors";
export { SectionContentEditor } from "./SectionContentEditor";
