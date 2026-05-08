/**
 * @file HeroScrollIndicator.tsx
 * @description Renders hero scroll indicator pointing to first section
 * Extracted from HeroSection.tsx - Phase 6.1
 */

import { ScrollIndicator } from "../../ScrollIndicator";
import { Section } from "@/types/page";

interface HeroScrollIndicatorProps {
  sortedSections: Section[];
}

export const HeroScrollIndicator = ({ sortedSections }: HeroScrollIndicatorProps) => (
  sortedSections.length > 0 ? (
    <ScrollIndicator
      targetSectionId={`section-${sortedSections[0].id}`}
      color="white"
    />
  ) : null
);
