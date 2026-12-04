/**
 * @file SectionBlock.tsx
 * @description One full-width section rendered inside its SectionWrapper (backgrounds,
 * dividers, card frame) with its title/subtitle/content. Extracted verbatim from the
 * byte-identical `renderWrappedSection` callback that lived in both PublicLanding and
 * SectionPagePreview. The per-render style getters (radius/shadow/animation) and the
 * colors/styleSettings/handlers are passed in as props so the body is unchanged.
 * Export-safe (public tree, site tokens only). The hosted `/:slug` route reaches it
 * through SectionPagePreview.
 */

import type { Section, Page, EffectiveColors, StyleSettings } from "@/types";
import { toCSS } from "@/lib/colors";
import { parseSimpleMarkdown } from "@/lib/public/simple-markdown";
import { hasPlainText } from "@/lib/public/rich-text";
import { getTitleSizeClasses } from "@/lib/public/title-heading";
import { getAlignmentClasses } from "@/lib/public/alignment-classes";
import { SafeHtml } from "@/components/shared/SafeHtml";
import { RichTextContent } from "@/components/shared/RichTextContent";
import { isEmbedSection, isSpacerSection } from "@/lib/section-layout-matrix";
import { pricingCardMaxWidthClass } from "@/lib/public/pricing-layout";
import { SectionWrapper } from "./SectionWrapper";
import { renderSectionContent } from "./section-render-content";

export interface SectionBlockProps {
  section: Section;
  page: Page;
  colors: EffectiveColors;
  styleSettings: StyleSettings;
  isPreview: boolean;
  collapseTop?: boolean;
  /** First boxed (card) block under the navbar: compact top inset. */
  compactTop?: boolean;
  /** First block with the main hero hidden: render full-bleed & flush under the
   *  navbar (edge-to-edge, no card inset/padding/radius). */
  flushToNav?: boolean;
  getBorderRadiusValue: () => string;
  getShadowValue: () => string;
  getSectionAnimationClass: () => string;
  getAnimationSpeedClass: () => string;
  onSectionClick?: (sectionId: string) => void;
  onBlogNavigate?: (slug: string) => void;
}

export function SectionBlock({
  section,
  page,
  colors,
  styleSettings,
  isPreview,
  collapseTop = false,
  compactTop = false,
  flushToNav = false,
  getBorderRadiusValue,
  getShadowValue,
  getSectionAnimationClass,
  getAnimationSpeedClass,
  onSectionClick,
  onBlogNavigate,
}: SectionBlockProps) {
  // Spacer card: no title/subtitle/content, always borderless.
  const isEmpty = isSpacerSection(section.type);
  // A full-width hero band owns its vertical rhythm (symmetric padding + min-height
  // + its own container), so the wrapper adds no padding/inset on top of it. A
  // visible section title above the hero keeps the regular wrapper spacing, since
  // that heading would otherwise touch the band's top and the screen edges.
  const selfPadded =
    section.type === "hero" &&
    section.layout === "full-width" &&
    !(hasPlainText(section.label) && section.show_title !== false);
  return (
      <SectionWrapper
        id={section.id}
        layout={section.layout}
        backgroundType={section.background_type ?? "default"}
        backgroundColor={section.background_color}
        gradientStart={section.gradient_start}
        gradientEnd={section.gradient_end}
        backgroundImage={section.background_image}
        backgroundImageMobile={section.background_image_mobile}
        backgroundImageFocal={section.background_image_focal}
        backgroundImageMobileFocal={section.background_image_mobile_focal}
        backgroundImageWhole={section.background_image_whole}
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
        borderRadius={getBorderRadiusValue()}
        boxShadow={getShadowValue()}
        borderColor={toCSS(colors.border)}
        dividerType={section.divider_type as "none" | "wave" | "slant" | "curve" | "triangle" | "glow" | "shadow" | undefined}
        dividerColor={section.divider_color ? toCSS(section.divider_color) : toCSS(colors.background)}
        dividerIntensity={section.divider_intensity}
        glowColor={toCSS(colors.glow)}
        cardEffectStyle={page.card_effect_style}
        cardStyle={isEmpty ? "borderless" : section.card_style}
        hostsEmbed={isEmbedSection(section.type)}
        cardMaxWidthClass={section.type === "pricing" ? pricingCardMaxWidthClass(section.content) : undefined}
        isPreview={isPreview}
        onEditSection={onSectionClick}
        entranceClass={getSectionAnimationClass()}
        speedClass={getAnimationSpeedClass()}
        spacingToNext={section.spacing_to_next}
        fullWidthInset={section.full_width_inset}
        collapseTop={collapseTop}
        compactTop={compactTop}
        flushToNav={flushToNav}
        selfPadded={selfPadded}
      >
        {!isEmpty && (
          <>
            {/* Only render the heading when it carries text (markup-only counts as
                empty). A hidden-but-non-empty title keeps its sr-only SEO heading,
                but an EMPTY one is never emitted — audit tools flag `<h2></h2>`
                even when it is visually hidden. An empty *visible* heading also had
                `mb-6`, and an empty block self-collapses its top+bottom margins
                into one 24px margin that escapes upward through a `pt-0` (flush)
                section — leaving a gap under the navbar. */}
            {hasPlainText(section.label) && (
              <SafeHtml
                as={section.title_heading_level ?? "h2"}
                html={parseSimpleMarkdown(section.label)}
                className={`${getTitleSizeClasses(section.title_heading_level, "default")} font-bold ${section.show_subtitle !== false && section.description ? "mb-2" : "mb-6"} ${getAlignmentClasses(section.title_alignment)} ${getSectionAnimationClass()} ${getAnimationSpeedClass()} ${section.show_title === false ? "sr-only" : ""}`}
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
                className={`text-sm sm:text-base md:text-lg opacity-80 mb-6 ${getAlignmentClasses(section.title_alignment)} ${getSectionAnimationClass()} ${getAnimationSpeedClass()} ${section.show_subtitle === false ? "sr-only" : ""}`}
                style={section.subtitle_color ? { color: toCSS(section.subtitle_color) } : undefined}
              />
            )}
            <div
              className={`${getSectionAnimationClass()} ${getAnimationSpeedClass()}`}
              style={{ animationDelay: "0.1s" }}
            >
              {renderSectionContent(section, page, colors, styleSettings, isPreview, undefined, onBlogNavigate, flushToNav)}
            </div>
          </>
        )}
      </SectionWrapper>
  );
}
