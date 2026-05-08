/**
 * @file useSectionCRUD.ts
 * @description Hook for section CRUD operations with translation support
 * 
 * IMPORTANT: All setPage calls use functional updates (prev => ...) to avoid
 * stale closure bugs where rapid updates would overwrite each other.
 */

import { useCallback } from "react";
import { useEditorLanguage } from "@/contexts/EditorLanguageContext";
import type { Page, Section } from "@/types/page";

interface UseSectionCRUDProps {
  page: Page;
  setPage: (pageOrUpdater: Page | ((prev: Page) => Page)) => void;
  setExpandedSections: React.Dispatch<React.SetStateAction<Set<number>>>;
}

/** Section fields that support per-language translation */
const TRANSLATABLE_SECTION_FIELDS = new Set(["label", "description"]);

export function useSectionCRUD({ page, setPage, setExpandedSections }: UseSectionCRUDProps) {
  // Read-only reference for returning current sections (not used in updates)
  const sections = page?.sections || [];
  const { currentLanguage, isDefaultLanguage } = useEditorLanguage();

  const addSection = useCallback(() => {
    const newSection: Section = {
      id: Date.now(),
      type: "about",
      label: "New Section",
      description: "",
      show: true,
      sort_order: 0, // Will be set correctly below
      layout: "card",
      background_type: "default",
      content: {},
    };
    
    setPage(prev => {
      const currentSections = prev.sections || [];
      return {
        ...prev,
        sections: [...currentSections, { ...newSection, sort_order: currentSections.length }],
      };
    });
  }, [setPage]);

  const handleCSVImport = useCallback((importedSections: Section[]) => {
    setPage(prev => ({
      ...prev,
      sections: [...(prev.sections || []), ...importedSections],
    }));
  }, [setPage]);

  const updateSection = useCallback((
    index: number,
    fieldOrUpdates: string | Record<string, unknown>,
    value?: unknown
  ) => {
    setPage(prev => {
      const currentSections = prev.sections || [];

      // Guard: check if section exists
      if (!currentSections[index]) {
        console.error("[CRUD] ERROR: section at index does not exist", {
          index,
          sectionsLength: currentSections.length
        });
        return prev; // No-op
      }

      const section = currentSections[index];

      // For non-default language, route translatable fields to translations
      if (!isDefaultLanguage && typeof fieldOrUpdates === 'string' && TRANSLATABLE_SECTION_FIELDS.has(fieldOrUpdates)) {
        const translations = { ...(prev.translations || {}) } as Record<string, Record<string, unknown>>;
        const langTranslation = { ...(translations[currentLanguage] || {}) } as Record<string, unknown>;
        const sectionsTranslation = { ...((langTranslation.sections as Record<string, unknown>) || {}) };

        sectionsTranslation[String(section.id)] = {
          ...((sectionsTranslation[String(section.id)] as Record<string, unknown>) || {}),
          [fieldOrUpdates]: value,
        };

        langTranslation.sections = sectionsTranslation;
        translations[currentLanguage] = langTranslation;
        return { ...prev, translations };
      }

      const updatedSections = [...currentSections];
      if (typeof fieldOrUpdates === 'string') {
        updatedSections[index] = { ...updatedSections[index], [fieldOrUpdates]: value };
      } else {
        updatedSections[index] = { ...updatedSections[index], ...fieldOrUpdates };
      }

      // Temporary debug log to confirm correct section is being updated
      console.log("[CRUD] updateSection (functional):", {
        index,
        sectionId: currentSections[index].id,
        fieldOrUpdates,
        value,
        result: {
          divider_type: updatedSections[index].divider_type,
          divider_color: updatedSections[index].divider_color,
          divider_intensity: updatedSections[index].divider_intensity,
        },
      });

      return { ...prev, sections: updatedSections };
    });
  }, [setPage, currentLanguage, isDefaultLanguage]);

  const removeSection = useCallback((index: number) => {
    setPage(prev => {
      const currentSections = prev.sections || [];
      const sectionToRemove = currentSections[index];
      
      if (sectionToRemove) {
        setExpandedSections(expSet => {
          const next = new Set(expSet);
          next.delete(sectionToRemove.id);
          return next;
        });
      }

      return {
        ...prev,
        sections: currentSections.filter((_, i) => i !== index).map((s, i) => ({ ...s, sort_order: i })),
      };
    });
  }, [setPage, setExpandedSections]);

  const updateSectionContent = useCallback((index: number, content: Record<string, unknown>) => {
    setPage(prev => {
      const currentSections = prev.sections || [];
      const section = currentSections[index];
      
      if (!section) return prev;

      if (isDefaultLanguage) {
        // Default language: update section.content directly
        const updatedSections = [...currentSections];
        updatedSections[index] = {
          ...updatedSections[index],
          content: { ...updatedSections[index].content, ...content },
        };
        return { ...prev, sections: updatedSections };
      } else {
        // Non-default language: save to translations object
        const translations = { ...(prev.translations || {}) } as Record<string, Record<string, unknown>>;
        const langTranslation = { ...(translations[currentLanguage] || {}) } as Record<string, unknown>;
        const sectionsTranslation = { ...((langTranslation.sections as Record<string, unknown>) || {}) };
        
        sectionsTranslation[String(section.id)] = {
          ...((sectionsTranslation[String(section.id)] as Record<string, unknown>) || {}),
          ...content,
        };
        
        langTranslation.sections = sectionsTranslation;
        translations[currentLanguage] = langTranslation;
        return { ...prev, translations };
      }
    });
  }, [setPage, currentLanguage, isDefaultLanguage]);

  const moveSection = useCallback((fromIndex: number, direction: 'up' | 'down') => {
    setPage(prev => {
      const currentSections = prev.sections || [];
      const toIndex = direction === 'up' ? fromIndex - 1 : fromIndex + 1;
      
      // Guard: check bounds
      if (toIndex < 0 || toIndex >= currentSections.length) {
        return prev; // No-op if out of bounds
      }
      
      const updatedSections = [...currentSections];
      // Swap the two sections
      [updatedSections[fromIndex], updatedSections[toIndex]] = 
        [updatedSections[toIndex], updatedSections[fromIndex]];
      
      // Update sort_order for both swapped sections
      updatedSections[fromIndex] = { ...updatedSections[fromIndex], sort_order: fromIndex };
      updatedSections[toIndex] = { ...updatedSections[toIndex], sort_order: toIndex };
      
      return { ...prev, sections: updatedSections };
    });
  }, [setPage]);

  const duplicateSection = useCallback((index: number) => {
    setPage(prev => {
      const currentSections = prev.sections || [];
      const sectionToDuplicate = currentSections[index];
      
      if (!sectionToDuplicate) return prev;
      
      const duplicatedSection: Section = {
        ...sectionToDuplicate,
        id: Date.now(),
        label: `${sectionToDuplicate.label} (copy)`,
        sort_order: index + 1,
      };
      
      // Insert after the original section
      const updatedSections = [
        ...currentSections.slice(0, index + 1),
        duplicatedSection,
        ...currentSections.slice(index + 1),
      ].map((s, i) => ({ ...s, sort_order: i }));
      
      return { ...prev, sections: updatedSections };
    });
  }, [setPage]);

  return {
    sections,
    addSection,
    handleCSVImport,
    updateSection,
    removeSection,
    updateSectionContent,
    moveSection,
    duplicateSection,
  };
}
