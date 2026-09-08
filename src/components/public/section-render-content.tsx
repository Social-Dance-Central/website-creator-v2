/**
 * @file section-render-content.tsx
 * @description The shared "render one section" helper for the public page renderers.
 * Extracted from the byte-identical `renderContent` / `renderSectionContent` copies in
 * PublicLanding and SectionPagePreview: it wires a `Section` into `<SectionRenderer>`
 * with the page-derived props (pageId, plain-text pageTitle). Export-safe (public tree).
 * NB: SectionPage keeps its own null-safe variant (its page/pageId/pageTitle can be
 * undefined mid-load), so it is intentionally not folded in here.
 */

import type { Section, Page, EffectiveColors, StyleSettings } from "@/types";
import { toPlainText } from "@/lib/public/rich-text";
import { SectionRenderer } from "./sections/SectionRenderer";

export function renderSectionContent(
  section: Section,
  page: Page,
  colors: EffectiveColors,
  styleSettings: StyleSettings,
  isPreview: boolean,
  cardColumns?: number,
  onBlogNavigate?: (slug: string) => void,
) {
  return (
    <SectionRenderer
      section={section}
      effectiveColors={colors}
      styleSettings={styleSettings}
      page={page}
      pageId={page.id}
      pageTitle={toPlainText(page.title)}
      isPreview={isPreview}
      cardColumns={cardColumns}
      onBlogNavigate={onBlogNavigate}
    />
  );
}
