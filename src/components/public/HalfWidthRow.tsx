/**
 * @file HalfWidthRow.tsx
 * @description Groups 2 half-width section cards side-by-side using SectionWrapper(layout="card-half").
 */

import { parseSimpleMarkdown } from "@/lib/public/simple-markdown";
import { SafeHtml } from "@/components/shared/SafeHtml";
import { SectionWrapper } from "./SectionWrapper";
import { SectionDivider } from "./SectionDivider";
import { toCSS } from "@/lib/colors";
import type { EffectiveColors, Section } from "@/types";

function getAlignmentClasses(alignment?: "left" | "center" | "right"): string {
  switch (alignment) {
    case "center": return "text-center";
    case "right":  return "text-right";
    default:       return "text-left";
  }
}

interface HalfWidthRowProps {
  sections: Section[];
  colors: EffectiveColors;
  styleSettings: { fontHeading: string };
  borderRadius: string;
  boxShadow: string;
  borderColor: string;
  glowEnabled?: boolean;
  cardEffectStyle?: string;
  getSectionAnimationClass: () => string;
  getAnimationSpeedClass: () => string;
  /** Renders section-type-specific content for a section */
  renderSection: (section: Section, isHalfWidth?: boolean) => React.ReactNode;
  isPreview?: boolean;
  onSectionClick?: (sectionId: string) => void;
}

export function HalfWidthRow({
  sections,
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
}: HalfWidthRowProps) {
  const lastSection = sections[sections.length - 1];

  return (
    <div>
      <div className="container mx-auto px-4 py-8 md:py-12">
        <div className="flex flex-col sm:flex-row flex-wrap justify-center gap-3 sm:gap-4 md:gap-6 max-w-5xl mx-auto">
          {sections.map((section) => (
            <SectionWrapper
              key={section.id}
              id={section.id}
              layout="card-half"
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
              <h2
                className={`text-lg sm:text-xl md:text-2xl font-bold ${section.show_subtitle !== false && section.description ? "mb-2" : "mb-4"} ${getAlignmentClasses(section.title_alignment)} ${getSectionAnimationClass()} ${getAnimationSpeedClass()} ${section.show_title === false ? "sr-only" : ""}`}
                style={{
                  animationDelay: "0s",
                  fontFamily: `'${styleSettings.fontHeading}', system-ui, sans-serif`,
                  color: toCSS(section.title_color || colors.heading),
                }}
              >
                {section.label}
              </h2>
              {section.description && (
                <SafeHtml
                  html={parseSimpleMarkdown(section.description)}
                  className={`text-sm opacity-80 mb-4 ${getAlignmentClasses(section.title_alignment)} ${getSectionAnimationClass()} ${getAnimationSpeedClass()} ${section.show_subtitle === false ? "sr-only" : ""}`}
                  style={section.subtitle_color ? { color: toCSS(section.subtitle_color) } : undefined}
                />
              )}
              <div
                className={`${getSectionAnimationClass()} ${getAnimationSpeedClass()}`}
                style={{ animationDelay: "0.1s" }}
              >
                {renderSection(section, true)}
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
          layout="card-half"
        />
      )}
    </div>
  );
}
