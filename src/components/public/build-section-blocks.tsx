/**
 * @file build-section-blocks.tsx
 * @description The shared page-body packer for the public renderers. Turns an
 * ordered section list into the rendered block sequence: consecutive same-layout
 * card sections are grouped into one {@link CardGridRow} by *span units* (a wide
 * card takes 2 of N slots, break before the row overflows); everything else is a
 * {@link SectionBlock}. In the editor preview each block is followed by a
 * zero-height {@link AddSectionGap} "+" overlay (it takes no layout space, so the
 * preview's spacing is byte-for-byte the published spacing), and a "minimal"
 * trailing gap collapses the next block's top padding (`collapseTop`).
 *
 * This is the single source of the packing algorithm used by PublicLanding (home)
 * and SectionPagePreview (sub-page) — the two byte-identical copies that used to
 * diverge only by their input list and the gap-insert overrides (C-D1). It is a
 * PURE function (no hooks) that renders shared `public/` components, so it ships
 * to exports via the auto-collector.
 *
 * Collapsed edges (first block under the navbar via `collapseFirstTop`, or either
 * side of a "minimal" seam): a full-bleed band (full-width layout, or any block
 * made `flushToNav`) goes to 0; a BOXED block (single card / card-grid row) keeps a
 * compact inset (`compactTop` / boxed `bottomPadClass`) so a card never touches
 * the navbar or an adjacent band.
 */

import type { ReactNode } from "react";
import type { EffectiveColors, Page, Section, StyleSettings } from "@/types";
import { toCSS } from "@/lib/colors";
import { getCardGridColumns, getCardSpan, isCardGridLayout } from "@/lib/section-layout-matrix";
import { SectionBlock } from "./SectionBlock";
import { CardGridRow } from "./CardGridRow";
import { AddSectionGap } from "./AddSectionGap";

export interface BuildSectionBlocksDeps {
  colors: EffectiveColors;
  styleSettings: StyleSettings;
  isPreview: boolean;
  getBorderRadiusValue: () => string;
  getShadowValue: () => string;
  getSectionAnimationClass: () => string;
  getAnimationSpeedClass: () => string;
  /** Render one section's inner content (the P1 `renderSectionContent`), given
   *  the resolved (translated) page each renderer supplies. */
  renderSection: (section: Section, cardColumns: number | undefined, resolvedPage: Page) => ReactNode;
  onSectionClick?: (sectionId: string) => void;
  onBlogNavigate?: (slug: string) => void;
  /** Editor-only inline "+" insert. `overrides` links the new section (sub-pages
   *  pass a child-of-main bag; the main page passes nothing). */
  onAddSectionAfter?: (afterSectionId: string, overrides?: Partial<Section>) => void;
  onCardSpanChange?: (sectionId: string, span: 1 | 2) => void;
  /** Extra fields applied to a section inserted via a gap (see `onAddSectionAfter`). */
  childOverrides?: Partial<Section>;
  /** Collapse the FIRST block's top padding so it sits flush with whatever is
   *  above `<main>` (the navbar). Used by the home page when the main hero is
   *  hidden/effectively empty, and by every sub-page, otherwise the first section's
   *  default top padding reads as an empty band under the navbar. Only a full-bleed
   *  first block goes to `pt-0`: a boxed one (card / card-grid row) that is not made
   *  `flushToNav` gets a compact inset so the card doesn't touch the navbar. */
  collapseFirstTop?: boolean;
  /** Whether the FIRST block should additionally render full-bleed (edge-to-edge,
   *  no card inset/padding/radius) as a hero replacement. Defaults to
   *  `collapseFirstTop`. Sub-pages pass `false` so the first section only loses its
   *  top padding but keeps its card chrome (there is no hero to replace). */
  flushFirstToNav?: boolean;
}

/** Pack `sections` (already ordered/filtered by the caller) into the body blocks. */
export function buildSectionBlocks(
  sections: Section[],
  resolvedPage: Page,
  deps: BuildSectionBlocksDeps,
): ReactNode[] {
  const {
    colors,
    styleSettings,
    isPreview,
    getBorderRadiusValue,
    getShadowValue,
    getSectionAnimationClass,
    getAnimationSpeedClass,
    renderSection,
    onSectionClick,
    onBlogNavigate,
    onAddSectionAfter,
    onCardSpanChange,
    childOverrides,
    collapseFirstTop,
    flushFirstToNav,
  } = deps;

  const elements: ReactNode[] = [];

  // Editor-only: a "+" after each top-level element lets the user insert a new
  // section at that spot. It is a zero-height overlay on the seam, so it never
  // changes the spacing the preview shows (incl. after "minimal" sections).
  const pushGap = (controlling: Section) => {
    if (isPreview && onAddSectionAfter) {
      elements.push(
        <AddSectionGap
          key={`add-gap-${controlling.id}`}
          onClick={() => { onAddSectionAfter(controlling.id, childOverrides); }}
        />,
      );
    }
  };

  let i = 0;
  // The section controlling the trailing gap of the previously-emitted block
  // (a plain section = itself; a card row = its last card). "minimal" spacing
  // collapses the next block's top padding to sit flush.
  let prevControlling: Section | null = null;
  while (i < sections.length) {
    const section = sections[i];
    if (!section) {
      i++;
      continue;
    }
    const isFirst = prevControlling === null;
    // Stronger signal than `collapseTop`: only the FIRST block, and only when it
    // replaces a hidden main hero. Renders that block full-bleed (edge-to-edge, no
    // card inset/padding/radius) flush under the navbar. Decoupled from
    // `collapseFirstTop` via `flushFirstToNav` (defaults to it) so sub-pages can
    // collapse the top padding WITHOUT stripping the first section's card chrome.
    // Deliberately narrower than `collapseTop`, which also fires after any
    // "minimal"-spacing section and must keep its padding-only behavior.
    const flushToNav = isFirst && (flushFirstToNav ?? collapseFirstTop) === true;
    // A block's top collapses when it is the first block under the navbar with
    // `collapseFirstTop` set (home page with the main hero hidden, every sub-page —
    // no empty band under the navbar) or when the previous block chose "minimal".
    // A full-bleed block (full-width layout, or made `flushToNav`) then sits flush
    // (`pt-0`); a BOXED one (card / card-grid row keeping its card chrome) gets a
    // compact inset instead, since `pt-0` glues the card's border to the navbar
    // or to the band above it.
    const collapses =
      (isFirst && collapseFirstTop === true) || prevControlling?.spacing_to_next === "minimal";
    const keepsInset =
      (section.layout === "card" || isCardGridLayout(section.layout)) && !flushToNav;
    const collapseTop = collapses && !keepsInset;
    const compactTop = collapses && keepsInset;
    const cols = getCardGridColumns(section.layout);
    if (cols) {
      const group: Section[] = [section];
      let units = getCardSpan(section.card_span, cols);
      let j = i + 1;
      while (j < sections.length) {
        const next = sections[j];
        if (!next || next.layout !== section.layout) break;
        const nextSpan = getCardSpan(next.card_span, cols);
        if (units + nextSpan > cols) break;
        group.push(next);
        units += nextSpan;
        j++;
      }
      const capturedPage = resolvedPage;
      elements.push(
        <CardGridRow
          key={`grid-row-${section.id}`}
          sections={group}
          columns={cols}
          layout={section.layout}
          colors={colors}
          styleSettings={styleSettings}
          borderRadius={getBorderRadiusValue()}
          boxShadow={getShadowValue()}
          borderColor={toCSS(colors.border)}
          cardEffectStyle={resolvedPage.card_effect_style}
          getSectionAnimationClass={getSectionAnimationClass}
          getAnimationSpeedClass={getAnimationSpeedClass}
          renderSection={(s, cardColumns) => renderSection(s, cardColumns, capturedPage)}
          isPreview={isPreview}
          onSectionClick={onSectionClick}
          onCardSpanChange={onCardSpanChange}
          collapseTop={collapseTop}
          compactTop={compactTop}
          flushToNav={flushToNav}
        />,
      );
      pushGap(group[group.length - 1] ?? section);
      prevControlling = group[group.length - 1] ?? section;
      i = j;
    } else {
      elements.push(
        <SectionBlock
          key={section.id}
          section={section}
          page={resolvedPage}
          colors={colors}
          styleSettings={styleSettings}
          isPreview={isPreview}
          collapseTop={collapseTop}
          compactTop={compactTop}
          flushToNav={flushToNav}
          getBorderRadiusValue={getBorderRadiusValue}
          getShadowValue={getShadowValue}
          getSectionAnimationClass={getSectionAnimationClass}
          getAnimationSpeedClass={getAnimationSpeedClass}
          onSectionClick={onSectionClick}
          onBlogNavigate={onBlogNavigate}
        />,
      );
      pushGap(section);
      prevControlling = section;
      i++;
    }
  }
  return elements;
}
