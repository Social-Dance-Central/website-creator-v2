/**
 * @file renderSectionsWithLayout.tsx
 * @description Shared grouping logic for half-width sections.
 * Does NOT render SectionWrapper internals - just handles card-half grouping.
 * Each page provides its own renderSection implementation.
 */

import React from "react";
import { HalfWidthRow } from "./HalfWidthRow";
import type { EffectiveColors, Section } from "@/types/page";

interface RenderSectionsOptions {
  sections: Section[] | undefined;
  startIndexOffset?: number;
  colors: EffectiveColors;
  styleSettings: { fontHeading: string };
  borderRadius: string;
  boxShadow: string;
  borderColor: string;
  glowEnabled: boolean;
  cardEffectStyle?: string;
  getSectionAnimationClass: () => string;
  getAnimationSpeedClass: () => string;
  /** Each page provides its own renderSection implementation */
  renderSection: (section: Section, globalIndex: number) => React.ReactNode;
  /** Content renderer for HalfWidthRow (with isHalfWidth flag) */
  renderSectionContent: (section: Section, isHalfWidth?: boolean) => React.ReactNode;
  /** Preview mode props for edit functionality */
  isPreview?: boolean;
  onSectionClick?: (sectionId: string) => void;
}

export function renderSectionsWithLayout(options: RenderSectionsOptions): React.ReactNode[] {
  const {
    startIndexOffset = 0,
    renderSection,
    renderSectionContent,
    colors,
    styleSettings,
    borderRadius,
    boxShadow,
    borderColor,
    glowEnabled,
    cardEffectStyle,
    getSectionAnimationClass,
    getAnimationSpeedClass,
    isPreview,
    onSectionClick,
  } = options;

  // Guard: handle empty/undefined sections
  const sections = options.sections ?? [];
  if (!sections.length) return [];

  const elements: React.ReactNode[] = [];
  let i = 0;

  while (i < sections.length) {
    const section = sections[i];
    const globalIndex = startIndexOffset + i;

    if (section.layout === "card-half") {
      // Group consecutive half-width cards (max 2 per row)
      const halfWidthGroup: Section[] = [section];
      let j = i + 1;

      // Optional extra safety: use optional chaining
      while (j < sections.length && sections[j]?.layout === "card-half" && halfWidthGroup.length < 2) {
        halfWidthGroup.push(sections[j]);
        j++;
      }

        elements.push(
          <HalfWidthRow
            key={`half-row-${section.id}`}
            sections={halfWidthGroup}
            startIndex={globalIndex}  // Uses globalIndex, not local i
            colors={colors}
            styleSettings={styleSettings}
            borderRadius={borderRadius}
            boxShadow={boxShadow}
            borderColor={borderColor}
            glowEnabled={glowEnabled}
            cardEffectStyle={cardEffectStyle}
            getSectionAnimationClass={getSectionAnimationClass}
            getAnimationSpeedClass={getAnimationSpeedClass}
            renderSection={renderSectionContent}
            isPreview={isPreview}
            onSectionClick={onSectionClick}
          />
        );

      i = j;
    } else {
      // Let each page render non-half-width sections with its own logic
      elements.push(renderSection(section, globalIndex));  // Uses globalIndex
      i++;
    }
  }

  return elements;
}
