/**
 * @file HalfWidthRow.tsx
 * @description Renders a row of half-width section cards.
 */

import { toCSS } from "@/lib/public/colorUtils";
import { parseSimpleMarkdown } from "@/lib/public/simpleMarkdown";
import { SectionWrapper } from "./sections/SectionWrapper";
import { SectionDivider } from "./SectionDivider";
import type { EffectiveColors, Section } from "@/types/page";

// Helper for title/subtitle alignment classes
const getAlignmentClasses = (alignment?: "left" | "center" | "right") => {
  switch (alignment) {
    case "center": return "text-center";
    case "right": return "text-right";
    default: return "text-left";
  }
};

interface HalfWidthRowProps {
  sections: Section[];
  startIndex: number;
  colors: EffectiveColors;
  styleSettings: {
    fontHeading: string;
  };
  borderRadius: string;
  boxShadow: string;
  borderColor: string;
  glowEnabled: boolean;
  cardEffectStyle?: string;
  getSectionAnimationClass: () => string;
  getAnimationSpeedClass: () => string;
  renderSection: (section: Section, isHalfWidth?: boolean) => React.ReactNode;
  isPreview?: boolean;
  onSectionClick?: (sectionId: string) => void;
}

export const HalfWidthRow = ({
  sections,
  startIndex,
  colors,
  styleSettings,
  borderRadius,
  boxShadow,
  borderColor,
  glowEnabled,
  cardEffectStyle,
  getSectionAnimationClass,
  getAnimationSpeedClass,
  renderSection,
  isPreview = false,
  onSectionClick,
}: HalfWidthRowProps) => {
  const lastSection = sections[sections.length - 1];

  return (
    <div key={`half-row-${sections[0].id}`}>
      <div className="container mx-auto px-4 py-8 md:py-12">
        <div className="flex flex-col sm:flex-row flex-wrap justify-center gap-3 sm:gap-4 md:gap-6 max-w-5xl mx-auto">
          {sections.map((section, idx) => (
            <SectionWrapper
              key={section.id}
              id={String(section.id)}
              layout="card-half"
              backgroundType={section.background_type || "default"}
              backgroundColor={section.background_color}
              gradientStart={section.gradient_start}
              gradientEnd={section.gradient_end}
              backgroundImage={section.background_image}
              backgroundVideo={section.background_video}
              overlayOpacity={section.overlay_opacity ?? 50}
              primaryColor={toCSS(colors.primary)}
              cardColor={toCSS(colors.cardBg)}
              textColor={toCSS(colors.text)}
              index={startIndex + idx}
              borderRadius={borderRadius}
              boxShadow={boxShadow}
              borderColor={borderColor}
              glowColor={toCSS(colors.glow)}
              glowEnabled={glowEnabled}
              cardEffectStyle={cardEffectStyle}
              cardStyle={section.card_style}
              isPreview={isPreview}
              onEditSection={onSectionClick}
            >
              <h2
                className={`text-lg sm:text-xl md:text-2xl font-bold ${section.description ? 'mb-2' : 'mb-4'} ${getAlignmentClasses(section.title_alignment)} ${getSectionAnimationClass()} ${getAnimationSpeedClass()}`}
                style={{
                  animationDelay: '0s',
                  fontFamily: `'${styleSettings.fontHeading}', system-ui, sans-serif`,
                  ...(section.title_color ? { color: section.title_color } : {}),
                }}
              >
                {section.label}
              </h2>
              {section.description && (
                <p
                  className={`text-sm opacity-80 mb-4 ${getAlignmentClasses(section.title_alignment)} ${getSectionAnimationClass()} ${getAnimationSpeedClass()}`}
                  style={{ animationDelay: '0.05s', ...(section.subtitle_color ? { color: section.subtitle_color } : {}) }}
                  dangerouslySetInnerHTML={{ __html: parseSimpleMarkdown(section.description) }}
                />
              )}
              <div
                className={`${getSectionAnimationClass()} ${getAnimationSpeedClass()}`}
                style={{ animationDelay: '0.1s' }}
              >
                {renderSection(section, true)}
              </div>
            </SectionWrapper>
          ))}
        </div>
      </div>
      {lastSection.divider_type && lastSection.divider_type !== "none" && (
        <SectionDivider
          type={lastSection.divider_type as "wave" | "slant" | "curve" | "triangle" | "glow" | "shadow"}
          color={lastSection.divider_color ? toCSS(lastSection.divider_color) : toCSS(colors.background)}
          intensity={lastSection.divider_intensity}
          layout="card-half"
        />
      )}
    </div>
  );
};
