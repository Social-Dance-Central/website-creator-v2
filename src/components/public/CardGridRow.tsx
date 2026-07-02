/**
 * @file CardGridRow.tsx
 * @description Groups N side-by-side section cards into one responsive row using
 * SectionWrapper(layout=card-half|card-third|card-quarter). `columns` is the max
 * cards per row (2/3/4); the row wraps and collapses on smaller screens.
 */

import { parseSimpleMarkdown } from "@/lib/public/simple-markdown";
import { richTextHtml } from "@/lib/public/rich-text";
import { SafeHtml } from "@/components/shared/SafeHtml";
import { richTextContentClass } from "@/components/shared/rich-text-classes";
import { SectionWrapper } from "./SectionWrapper";
import { SectionDivider } from "./SectionDivider";
import { toCSS } from "@/lib/colors";
import type { EffectiveColors, Section, SectionLayout } from "@/types";

function getAlignmentClasses(alignment?: "left" | "center" | "right"): string {
  switch (alignment) {
    case "center": return "text-center";
    case "right":  return "text-right";
    default:       return "text-left";
  }
}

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
}: CardGridRowProps) {
  const lastSection = sections[sections.length - 1];

  return (
    <div>
      <div className="container mx-auto px-4 py-8 md:py-12">
        <div className={`flex flex-col sm:flex-row flex-wrap justify-center gap-3 sm:gap-4 md:gap-6 ${getContainerMaxWidth(columns)} mx-auto`}>
          {sections.map((section) => (
            <SectionWrapper
              key={section.id}
              id={section.id}
              layout={layout}
              backgroundType={section.background_type ?? "default"}
              backgroundColor={section.background_color}
              gradientStart={section.gradient_start}
              gradientEnd={section.gradient_end}
              backgroundImage={section.background_image}
              backgroundVideo={section.background_video}
              overlayOpacity={section.overlay_opacity ?? 50}
              primaryColor={toCSS(colors.primary)}
              cardColor={toCSS(colors.cardBg)}
              textColor={toCSS(colors.text)}
              borderRadius={borderRadius}
              boxShadow={boxShadow}
              borderColor={borderColor}
              glowColor={toCSS(colors.glow)}
              cardEffectStyle={cardEffectStyle}
              cardStyle={section.card_style}
              isPreview={isPreview}
              onEditSection={onSectionClick}
              entranceClass={getSectionAnimationClass()}
              speedClass={getAnimationSpeedClass()}
            >
              <SafeHtml
                as="h2"
                html={parseSimpleMarkdown(section.label)}
                className={`text-lg sm:text-xl md:text-2xl font-bold ${section.show_subtitle !== false && section.description ? "mb-2" : "mb-4"} ${getAlignmentClasses(section.title_alignment)} ${getSectionAnimationClass()} ${getAnimationSpeedClass()} ${section.show_title === false ? "sr-only" : ""}`}
                style={{
                  animationDelay: "0s",
                  fontFamily: `'${styleSettings.fontHeading}', system-ui, sans-serif`,
                  color: toCSS(section.title_color || colors.heading),
                }}
              />
              {section.description && (
                <SafeHtml
                  mode="permissive"
                  html={richTextHtml(section.description)}
                  className={`${richTextContentClass} text-sm opacity-80 mb-4 ${getAlignmentClasses(section.title_alignment)} ${getSectionAnimationClass()} ${getAnimationSpeedClass()} ${section.show_subtitle === false ? "sr-only" : ""}`}
                  style={section.subtitle_color ? { color: toCSS(section.subtitle_color) } : undefined}
                />
              )}
              <div
                className={`${getSectionAnimationClass()} ${getAnimationSpeedClass()}`}
                style={{ animationDelay: "0.1s" }}
              >
                {renderSection(section, columns)}
              </div>
            </SectionWrapper>
          ))}
        </div>
      </div>
      {lastSection?.divider_type && lastSection.divider_type !== "none" && (
        <SectionDivider
          type={lastSection.divider_type as "wave" | "slant" | "curve" | "triangle" | "glow" | "shadow"}
          color={lastSection.divider_color ? toCSS(lastSection.divider_color) : toCSS(colors.background)}
          intensity={lastSection.divider_intensity}
          layout={layout}
        />
      )}
    </div>
  );
}
