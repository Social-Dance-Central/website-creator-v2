/**
 * @file types.ts
 * @description Shared types for the Sections Editor
 */

import type { Page, Section } from "@/types/page";

export interface SectionsEditorProps {
  page: Page;
  setPage: (pageOrUpdater: Page | ((prev: Page) => Page)) => void;
  onExpandedSectionChange?: (sectionId: number | null) => void;
  onNavigateToPage?: (slug: string) => void;
  /** When set, resets page filter to ensure this section is visible */
  focusSectionId?: number | null;
}

export interface SectionEditorRendererProps {
  section: Section;
  index: number;
  updateSectionContent: (index: number, content: Record<string, unknown>) => void;
  sections: Section[];
  setPage: (page: Page) => void;
  page: Page;
}
