import { toCSS } from "@/lib/public/colorUtils";
import { parseSimpleMarkdown } from "@/lib/public/simpleMarkdown";
import { useEffectiveColors } from "@/hooks/public/useEffectiveColors";
import { useStyleSettings } from "@/hooks/public/useStyleSettings";
import { usePublicStyles } from "@/hooks/public/usePublicStyles";
import { usePublicLanguage } from "@/hooks/public/usePublicLanguage";
import { renderSectionContent } from "@/lib/public/sectionRenderer";
import { NavigationHeader } from "@/components/public/NavigationHeader";
import { FooterSection } from "@/components/public/FooterSection";
import { SectionWrapper } from "@/components/public/sections/SectionWrapper";
import { renderSectionsWithLayout } from "@/components/public/renderSectionsWithLayout";
import type { Page, Section } from "@/types/page";

const getAlignmentClasses = (alignment?: "left" | "center" | "right") => {
  switch (alignment) {
    case "center": return "text-center";
    case "right": return "text-right";
    default: return "text-left";
  }
};

interface SectionPagePreviewProps {
  page: Page | null;
  slug: string;
  onPreviewNavigate?: (path: string | null) => void;
  onBlogNavigate?: (slug: string) => void;
  onSectionClick?: (sectionId: number) => void;
}

export const SectionPagePreview = ({ page: basePage, slug, onPreviewNavigate, onSectionClick }: SectionPagePreviewProps) => {
  const { getTranslatedPage } = usePublicLanguage({ page: basePage });
  const page = getTranslatedPage();

  const colors = useEffectiveColors(page || {});
  const styleSettings = useStyleSettings(page || {});
  const {
    getAnimationSpeedClass,
    getSectionAnimationClass,
    getBorderRadiusValue,
    getShadowValue,
  } = usePublicStyles(styleSettings, {
    accent: colors.accent,
    primary: colors.primary,
    gradientEnd: colors.gradientEnd,
    buttonText: colors.buttonText,
  });

  if (!page) return null;

  const sections = page.sections || [];

  const mainSection = sections.find((s: Section) =>
    s.page_slug === slug &&
    s.show &&
    (s.navigation_mode === "page" || (s.navigation_mode === "hidden" && s.hidden_location === "page"))
  );

  if (!mainSection) {
    return (
      <div
        className="min-h-screen flex items-center justify-center"
        style={{ backgroundColor: toCSS(colors.background), color: toCSS(colors.text) }}
      >
        <p>Section not found: /{slug}</p>
      </div>
    );
  }

  const childHiddenSections = sections.filter((s: Section) =>
    s.show &&
    s.navigation_mode === "hidden" &&
    s.hidden_location === "parent" &&
    s.hidden_parent_id === mainSection.id
  ).sort((a: Section, b: Section) => a.sort_order - b.sort_order);

  const allVisibleSections = sections
    .filter((s: Section) => s.show)
    .sort((a: Section, b: Section) => a.sort_order - b.sort_order);

  const renderContent = (section: Section, isHalfWidth = false) => {
    return renderSectionContent({
      section,
      pageId: page.id,
      pageTitle: page.title,
      effectiveColors: colors,
      isPreview: true,
      isHalfWidth,
    });
  };

  const renderSection = (section: Section, globalIndex: number) => (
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
      index={globalIndex}
      borderRadius={getBorderRadiusValue()}
      boxShadow={getShadowValue()}
      glowColor={toCSS(colors.glow)}
      glowEnabled={page.card_glow_enabled !== false}
      cardEffectStyle={page.card_effect_style}
      cardStyle={section.card_style}
      dividerType={section.divider_type as "none" | "glow" | "wave" | "slant" | "curve" | "triangle" | "shadow" | undefined}
      dividerColor={section.divider_color ? toCSS(section.divider_color) : toCSS(colors.background)}
      dividerIntensity={section.divider_intensity}
      isPreview={true}
      onClick={onSectionClick ? () => onSectionClick(section.id) : undefined}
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
        {renderContent(section)}
      </div>
    </SectionWrapper>
  );

  return (
    <div
      className="min-h-screen"
      style={{
        overflowX: 'clip',
        backgroundColor: toCSS(colors.background),
        color: toCSS(colors.text),
        '--font-heading': `'${styleSettings.fontHeading}'`,
        fontFamily: `'${styleSettings.fontBody}', system-ui, sans-serif`,
      } as React.CSSProperties}
    >
      <NavigationHeader
        logo={colors.logo}
        logoAlt={page?.logo_alt}
        sections={allVisibleSections}
        backgroundColor={toCSS(colors.background)}
        textColor={toCSS(colors.text)}
        primaryColor={toCSS(colors.primary)}
        isPreview={true}
        onPreviewNavigate={onPreviewNavigate}
      />

      {renderSectionsWithLayout({
        sections: [mainSection, ...childHiddenSections],
        startIndexOffset: 0,
        colors,
        styleSettings,
        borderRadius: getBorderRadiusValue(),
        boxShadow: getShadowValue(),
        borderColor: toCSS(colors.border),
        glowEnabled: page.card_glow_enabled !== false,
        cardEffectStyle: page.card_effect_style,
        getSectionAnimationClass,
        getAnimationSpeedClass,
        renderSection,
        renderSectionContent: renderContent,
        isPreview: true,
      })}

      <FooterSection
        page={page}
        effectiveColorFooterBg={colors.footerBg}
        effectiveColorBorder={colors.border}
        effectiveColorSecondaryText={colors.secondaryText}
        effectiveColorLink={colors.link}
        effectiveColorPrimary={colors.primary}
        effectiveColorText={colors.text}
        fontHeading={styleSettings.fontHeading}
        isPreview={true}
      />
    </div>
  );
};
