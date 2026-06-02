/**
 * @file useSectionRendering.tsx
 * @description Hook for section filtering, sorting, and rendering logic
 */

import React, { useMemo, useCallback } from "react";
import { toCSS } from "@/lib/public/colorUtils";
import { parseSimpleMarkdown } from "@/lib/public/simpleMarkdown";
import { renderSectionContent } from "@/lib/public/sectionRenderer";
import { SectionWrapper } from "../sections/SectionWrapper";
import { HalfWidthRow } from "../HalfWidthRow";
import type { Page, Section, EffectiveColors } from "@/types/page";
import type { StyleSettings } from "@/hooks/public/useStyleSettings";

// Helper for title/subtitle alignment classes
const getAlignmentClasses = (alignment?: "left" | "center" | "right") => {
  switch (alignment) {
    case "center": return "text-center";
    case "right": return "text-right";
    default: return "text-left";
  }
};

interface UseSectionRenderingProps {
  page: Page;
  colors: EffectiveColors;
  styleSettings: StyleSettings;
  isPreview?: boolean;
  onSectionClick?: (sectionId: string) => void;
  onBlogNavigate?: (slug: string) => void;
  getBorderRadiusValue: () => string;
  getShadowValue: () => string;
  getSectionAnimationClass: () => string;
  getAnimationSpeedClass: () => string;
}

export function useSectionRendering({
  page,
  colors,
  styleSettings,
  isPreview = false,
  onSectionClick,
  onBlogNavigate,
  getBorderRadiusValue,
  getShadowValue,
  getSectionAnimationClass,
  getAnimationSpeedClass,
}: UseSectionRenderingProps) {
  // Get sorted sections for main content
  const sortedSections = useMemo(() => {
    const sections = Array.isArray(page.sections) ? page.sections as Section[] : [];
    return sections
      .filter((s) => {
        if (!s.show) return false;
        if (s.navigation_mode === "page") return false;
        if (s.navigation_mode === "hidden") {
          return !s.hidden_location || s.hidden_location === "main";
        }
        return true;
      })
      .sort((a, b) => a.sort_order - b.sort_order);
  }, [page.sections]);

  // Get all visible sections for navigation
  const allVisibleSections = useMemo(() => {
    const sections = Array.isArray(page.sections) ? page.sections as Section[] : [];
    return sections
      .filter((s) => s.show)
      .sort((a, b) => a.sort_order - b.sort_order);
  }, [page.sections]);

  // Render section content
  const renderSection = useCallback((section: Section, isHalfWidth = false) => {
    return renderSectionContent({
      section,
      pageId: page.id,
      pageTitle: page.title,
      effectiveColors: colors,
      isPreview,
      isHalfWidth,
      onBlogNavigate,
    });
  }, [page.id, page.title, colors, isPreview, onBlogNavigate]);

  // Build sections with half-width grouping
  const renderSections = useCallback(() => {
    const elements: React.ReactNode[] = [];
    let i = 0;
    
    while (i < sortedSections.length) {
      const section = sortedSections[i];
      
      if (section.layout === "card-half") {
        const halfWidthGroup: Section[] = [section];
        let j = i + 1;
        
        while (j < sortedSections.length && sortedSections[j].layout === "card-half" && halfWidthGroup.length < 2) {
          halfWidthGroup.push(sortedSections[j]);
          j++;
        }

        elements.push(
          <HalfWidthRow
            key={`half-row-${section.id}`}
            sections={halfWidthGroup}
            startIndex={i}
            colors={colors}
            styleSettings={styleSettings}
            borderRadius={getBorderRadiusValue()}
            boxShadow={getShadowValue()}
            borderColor={toCSS(colors.border)}
            glowEnabled={page.card_glow_enabled !== false}
            cardEffectStyle={page.card_effect_style}
            getSectionAnimationClass={getSectionAnimationClass}
            getAnimationSpeedClass={getAnimationSpeedClass}
            renderSection={renderSection}
            isPreview={isPreview}
            onSectionClick={onSectionClick}
          />
        );
        
        i = j;
      } else {
        elements.push(
          <SectionWrapper
            key={section.id}
            id={String(section.id)}
            layout={section.layout || "card"}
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
            index={i}
            borderRadius={getBorderRadiusValue()}
            boxShadow={getShadowValue()}
            borderColor={toCSS(colors.border)}
            dividerType={section.divider_type as "none" | "wave" | "slant" | "curve" | "triangle" | "glow" | "shadow" | undefined}
            dividerColor={section.divider_color ? toCSS(section.divider_color) : toCSS(colors.background)}
            dividerIntensity={section.divider_intensity}
            glowColor={toCSS(colors.glow)}
            glowEnabled={page.card_glow_enabled !== false}
            cardEffectStyle={page.card_effect_style}
            cardStyle={section.card_style}
            isPreview={isPreview}
            onEditSection={onSectionClick}
          >
            <h2
              className={`text-xl sm:text-2xl md:text-3xl font-bold ${section.description ? 'mb-2' : 'mb-6'} ${getAlignmentClasses(section.title_alignment)} ${getSectionAnimationClass()} ${getAnimationSpeedClass()}`}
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
                className={`text-sm sm:text-base md:text-lg opacity-80 mb-6 ${getAlignmentClasses(section.title_alignment)} ${getSectionAnimationClass()} ${getAnimationSpeedClass()}`}
                style={{ animationDelay: '0.05s', ...(section.subtitle_color ? { color: section.subtitle_color } : {}) }}
                dangerouslySetInnerHTML={{ __html: parseSimpleMarkdown(section.description) }}
              />
            )}
            <div
              className={`${getSectionAnimationClass()} ${getAnimationSpeedClass()}`}
              style={{ animationDelay: '0.1s' }}
            >
              {renderSection(section)}
            </div>
          </SectionWrapper>
        );
        
        i++;
      }
    }
    
    return elements;
  }, [
    sortedSections, 
    colors, 
    styleSettings, 
    page.card_glow_enabled,
    page.card_effect_style,
    getBorderRadiusValue, 
    getShadowValue, 
    getSectionAnimationClass, 
    getAnimationSpeedClass, 
    renderSection,
    isPreview,
    onSectionClick,
  ]);

  return {
    sortedSections,
    allVisibleSections,
    renderSections,
  };
}
