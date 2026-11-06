/**
 * @file section-render-content.tsx
 * @description The shared "render one section" helper for the public page renderers.
 * Extracted from the byte-identical `renderContent` / `renderSectionContent` copies in
 * PublicLanding and SectionPagePreview: it wires a `Section` into `<SectionRenderer>`
 * with the page-derived prop (pageId). Export-safe (public tree). The hosted `/:slug`
 * route (src/pages/SectionPage.tsx) renders through SectionPagePreview, so it uses
 * this helper too.
 */

import type { Section, Page, EffectiveColors, StyleSettings } from "@/types";
import { SectionRenderer } from "./sections/SectionRenderer";

export function renderSectionContent(
  section: Section,
  page: Page,
  colors: EffectiveColors,
  styleSettings: StyleSettings,
  isPreview: boolean,
  cardColumns?: number,
  onBlogNavigate?: (slug: string) => void,
  /** Full-bleed hero-replacement block: media renders with square corners. */
  bleed?: boolean,
) {
  return (
    <SectionRenderer
      section={section}
      effectiveColors={colors}
      styleSettings={styleSettings}
      page={page}
      pageId={page.id}
      isPreview={isPreview}
      cardColumns={cardColumns}
      onBlogNavigate={onBlogNavigate}
      bleed={bleed}
    />
  );
}
