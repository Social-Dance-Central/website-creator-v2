/**
 * @file types.ts
 * @description Shared types for SortableSectionCard components
 */

import type { Section, Page } from "@/types/page";

export interface SortableSectionCardProps {
  section: Section;
  index: number;
  isExpanded: boolean;
  onToggleExpanded: () => void;
  updateSection: (index: number, fieldOrUpdates: string | Record<string, unknown>, value?: unknown) => void;
  updateSectionContent: (index: number, content: Section['content']) => void;
  removeSection: (index: number) => void;
  renderSectionEditor: (section: Section, index: number) => React.ReactNode;
  allSections?: Section[];
  activeId?: number | null;
  page?: Page;
  moveSection?: (index: number, direction: 'up' | 'down') => void;
  totalSections?: number;
  duplicateSection?: (index: number) => void;
  onNavigateToPage?: (slug: string) => void;
}

export interface ParentInfo {
  type: "submenu" | "hidden";
  label?: string;
  slug?: string;
}
