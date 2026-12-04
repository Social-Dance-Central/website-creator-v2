/**
 * @file CardGridRow.tsx
 * @description Groups N side-by-side section cards into one responsive row using
 * SectionWrapper(layout=card-half|card-third|card-quarter). `columns` is the max
 * cards per row (2/3/4); the row wraps and collapses on smaller screens.
 */

import { useState } from "react";
import { parseSimpleMarkdown } from "@/lib/public/simple-markdown";
import { hasPlainText } from "@/lib/public/rich-text";
import { getTitleSizeClasses } from "@/lib/public/title-heading";
import { getAlignmentClasses } from "@/lib/public/alignment-classes";
import { SafeHtml } from "@/components/shared/SafeHtml";
import { RichTextContent } from "@/components/shared/RichTextContent";
import { SectionWrapper, getBackgroundStyle } from "./SectionWrapper";
import { BackgroundImageSizer, BackgroundMedia, WHOLE_IMAGE_CONTENT } from "./BackgroundMedia";
import { SectionDivider } from "./SectionDivider";
import { CardSpanHandle } from "./CardSpanHandle";
import { getCardSpan, isEmbedSection, isSpacerSection } from "@/lib/section-layout-matrix";
import { bottomPadClass, topPadClass, isSvgDivider } from "@/lib/public/section-spacing";
import { toCSS } from "@/lib/colors";
import type { EffectiveColors, Section, SectionLayout } from "@/types";

// Full literal class strings — Tailwind only emits classes it can see verbatim.
// Mobile 1-up → sm 2-up → lg full N-up; a span-2 card takes 2 tracks from sm up.
const GRID_COLS_CLASS: Record<number, string> = {
  2: "grid-cols-1 sm:grid-cols-2",
  3: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3",
  4: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4",
};
const COL_SPAN2_CLASS = "sm:col-span-2";

// Wider containers for 3/4-up rows so cards aren't cramped.
function getContainerMaxWidth(columns: number): string {
  if (columns >= 4) return "max-w-7xl";
  if (columns === 3) return "max-w-6xl";
  return "max-w-5xl";
}

interface CardGridRowProps {
  sections: Section[];
  /** Cards per row (2/3/4); drives the container width. */
  columns: number;
  /** The shared card-grid layout of every section in this row. */
  layout: SectionLayout;
  colors: EffectiveColors;
  styleSettings: { fontHeading: string };
  borderRadius: string;
  boxShadow: string;
  borderColor: string;
  glowEnabled?: boolean;
  cardEffectStyle?: string;
  getSectionAnimationClass: () => string;
  getAnimationSpeedClass: () => string;
  /** Renders section-type-specific content for a section. `cardColumns` is the
   *  number of cards in this row (2/3/4) so content can adapt to the card width. */
  renderSection: (section: Section, cardColumns?: number) => React.ReactNode;
  isPreview?: boolean;
  onSectionClick?: (sectionId: string) => void;
  /** Editor-only: commit a card's new span (1 or 2 slots) from the resize handle. */
  onCardSpanChange?: (sectionId: string, span: 1 | 2) => void;
  /** True when the PREVIOUS block chose "minimal" spacing → collapse this row's
   *  top padding so it sits flush with the section above. */
  collapseTop?: boolean;
  /** First row under the navbar (no hero above): compact top inset, not `pt-0`. */
  compactTop?: boolean;
  /** First block with the main hero hidden → drop the row's horizontal inset so
   *  it spans edge-to-edge under the navbar (secondary case; the common single
   *  image is a `card` layout handled by SectionBlock/SectionWrapper). */
  flushToNav?: boolean;
}

export function CardGridRow({
  sections,
  columns,
  layout,
  colors,
  styleSettings,
  borderRadius,
  boxShadow,
  borderColor,
  cardEffectStyle,
  getSectionAnimationClass,
  getAnimationSpeedClass,
  renderSection,
  isPreview = false,
  onSectionClick,
  onCardSpanChange,
  collapseTop = false,
  compactTop = false,
  flushToNav = false,
}: CardGridRowProps) {
  const lastSection = sections[sections.length - 1];
  // Live drag feedback: while a handle is dragged we render its draft span
  // before it's committed to the store.
  const [draft, setDraft] = useState<{ id: string; span: number } | null>(null);
  const canResize = isPreview && !!onCardSpanChange && columns >= 3;

  // Only rows that actually contain a wide card need the fixed N-track CSS grid
  // (which left-aligns partial rows). Rows of only normal cards keep the legacy
  // centered flex layout, so existing pages render pixel-identically.
  const hasSpan =
    (draft != null && draft.span >= 2) ||
    sections.some((s) => getCardSpan(s.card_span, columns) >= 2);
  const containerClass = hasSpan
    ? `grid ${GRID_COLS_CLASS[columns] ?? "grid-cols-1 sm:grid-cols-2"}`
    : "flex flex-col sm:flex-row flex-wrap justify-center";

  // Shared line background: a single band behind the whole row, sourced from the
  // first non-spacer section's (line) background. This is the shared source of
  // truth the editor also reads/writes, so "edits from any card apply to all".
  const bandSection = sections.find((s) => !isSpacerSection(s.type));
  const imageBand =
    bandSection && bandSection.background_type === "image" && bandSection.background_image
      ? bandSection
      : null;
  // Solid/gradient bands stay an inline background style; the image band is drawn
  // by a shared <BackgroundMedia> cover layer (anchored by its focal point).
  const bandStyle =
    bandSection &&
    bandSection.background_type &&
    bandSection.background_type !== "default" &&
    bandSection.background_type !== "image"
      ? getBackgroundStyle(
          bandSection.background_type,
          bandSection.background_color,
          bandSection.gradient_start,
          bandSection.gradient_end,
        )
      : undefined;

  const dividerType = lastSection?.divider_type;
  const dividerEl =
    dividerType && dividerType !== "none" ? (
      <SectionDivider
        type={dividerType as "wave" | "slant" | "curve" | "triangle" | "glow" | "shadow"}
        color={lastSection.divider_color ? toCSS(lastSection.divider_color) : toCSS(colors.background)}
        intensity={lastSection.divider_intensity}
        layout={layout}
      />
    ) : null;
  const svgDividerInBand = dividerEl !== null && isSvgDivider(dividerType);

  // "Show the whole image": the band is a one-column grid whose first cell stacks an
  // invisible in-flow copy of the image under the content, so the band is at least
  // as tall as the image (see BackgroundImageSizer); the in-band divider takes row 2.
  const wholeImage = !!imageBand?.background_image_whole;

  return (
    <div>
      <div className={`relative overflow-hidden${wholeImage ? " grid" : ""}`}>
        {bandStyle && (
          <div
            className="absolute inset-0 z-0 pointer-events-none"
            style={bandStyle}
            aria-hidden="true"
          />
        )}
        {imageBand && (
          <BackgroundMedia
            image={imageBand.background_image ?? ""}
            imageMobile={imageBand.background_image_mobile}
            focal={imageBand.background_image_focal}
            focalMobile={imageBand.background_image_mobile_focal}
            overlayOpacity={imageBand.overlay_opacity ?? 50}
          />
        )}
        {wholeImage && (
          <BackgroundImageSizer
            image={imageBand.background_image ?? ""}
            imageMobile={imageBand.background_image_mobile}
          />
        )}
        <div className={`${flushToNav ? "w-full px-0" : "container mx-auto px-4"} ${topPadClass(collapseTop, "grid", compactTop)} ${bottomPadClass(lastSection?.spacing_to_next, "grid", !flushToNav)} relative z-[1]${wholeImage ? ` ${WHOLE_IMAGE_CONTENT}` : ""}`}>
        <div className={`${containerClass} gap-3 sm:gap-4 md:gap-6 ${getContainerMaxWidth(columns)} mx-auto`}>
          {sections.map((section) => {
            const baseSpan = getCardSpan(section.card_span, columns);
            const span = draft?.id === section.id ? draft.span : baseSpan;
            // A span-2 card is as wide as `columns / 2` normal cards, so tell its
            // content it's less cramped (e.g. span-2 in a 4-up row acts 2-up).
            const effectiveCols = Math.max(1, Math.round(columns / span));
            // Spacer card: no title/subtitle/content, always borderless.
            const isEmpty = isSpacerSection(section.type);
            return (
            <SectionWrapper
              key={section.id}
              id={section.id}
              layout={layout}
              // Grid mode: col-span class; flex mode: undefined → legacy width class.
              gridSpanClass={hasSpan ? (span >= 2 ? COL_SPAN2_CLASS : "") : undefined}
              gridOverlay={
                canResize ? (
                  <CardSpanHandle
                    span={span}
                    cols={columns}
                    onPreview={(s) => { setDraft({ id: section.id, span: s }); }}
                    onCommit={(s) => {
                      setDraft(null);
                      if (s !== baseSpan) onCardSpanChange(section.id, s);
                    }}
                  />
                ) : undefined
              }
              backgroundType={section.background_type ?? "default"}
              backgroundColor={section.background_color}
              gradientStart={section.gradient_start}
              gradientEnd={section.gradient_end}
              backgroundImage={section.background_image}
              backgroundImageFocal={section.background_image_focal}
              backgroundImageMobileFocal={section.background_image_mobile_focal}
              backgroundVideo={section.background_video}
              overlayOpacity={section.overlay_opacity ?? 50}
              cardBackgroundType={section.card_background_type}
              cardBackgroundColor={section.card_background_color}
              cardGradientStart={section.card_gradient_start}
              cardGradientEnd={section.card_gradient_end}
              cardBackgroundImage={section.card_background_image}
              cardBackgroundImageFocal={section.card_background_image_focal}
              cardBackgroundVideo={section.card_background_video}
              cardOverlayOpacity={section.card_overlay_opacity ?? 50}
              cardHideBorder={section.card_hide_border}
              primaryColor={toCSS(colors.primary)}
              cardColor={toCSS(colors.cardBg)}
              textColor={toCSS(colors.text)}
              borderRadius={borderRadius}
              boxShadow={boxShadow}
              borderColor={borderColor}
              glowColor={toCSS(colors.glow)}
              cardEffectStyle={cardEffectStyle}
              cardStyle={isEmpty ? "borderless" : section.card_style}
              hostsEmbed={isEmbedSection(section.type)}
              isPreview={isPreview}
              onEditSection={onSectionClick}
              entranceClass={getSectionAnimationClass()}
              speedClass={getAnimationSpeedClass()}
            >
              {!isEmpty && (
                <>
                  {/* Skip the heading entirely when its text is empty (an empty
                      `<h2>` is flagged by audit tools even when sr-only). */}
                  {hasPlainText(section.label) && (
                    <SafeHtml
                      as={section.title_heading_level ?? "h2"}
                      html={parseSimpleMarkdown(section.label)}
                      className={`${getTitleSizeClasses(section.title_heading_level, "card")} font-bold ${section.show_subtitle !== false && section.description ? "mb-2" : "mb-4"} ${getAlignmentClasses(section.title_alignment)} ${getSectionAnimationClass()} ${getAnimationSpeedClass()} ${section.show_title === false ? "sr-only" : ""}`}
                      style={{
                        animationDelay: "0s",
                        fontFamily: `'${styleSettings.fontHeading}', system-ui, sans-serif`,
                        color: toCSS(section.title_color || colors.heading),
                      }}
                    />
                  )}
                  {section.description && (
                    <RichTextContent
                      html={section.description}
                      className={`text-sm opacity-80 mb-4 ${getAlignmentClasses(section.title_alignment)} ${getSectionAnimationClass()} ${getAnimationSpeedClass()} ${section.show_subtitle === false ? "sr-only" : ""}`}
                      style={section.subtitle_color ? { color: toCSS(section.subtitle_color) } : undefined}
                    />
                  )}
                  <div
                    className={`${getSectionAnimationClass()} ${getAnimationSpeedClass()}`}
                    style={{ animationDelay: "0.1s" }}
                  >
                    {renderSection(section, effectiveCols)}
                  </div>
                </>
              )}
            </SectionWrapper>
            );
          })}
        </div>
        </div>
        {/* SVG dividers sit inside the band, flush with its bottom edge (see
            isSvgDivider) — never as a separate in-flow strip after the row. */}
        {svgDividerInBand && <div className="relative z-[1]">{dividerEl}</div>}
      </div>
      {!svgDividerInBand && dividerEl}
    </div>
  );
}
