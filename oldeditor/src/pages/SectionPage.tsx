/**
 * @file SectionPage.tsx
 * @description Public page for standalone section pages (navigation_mode="page").
 * Fetches page data and renders the specific section.
 */

import { useParams } from "react-router-dom";
import NotFound from "./NotFound";
import { SDCLoader } from "@/components/ui/sdc-loader";
import { useState, useEffect } from "react";
import { useHashScroll } from "@/hooks/public/useHashScroll";
import { toCSS, toHSLValues } from "@/lib/public/colorUtils";
import { parseSimpleMarkdown } from "@/lib/public/simpleMarkdown";
import { useEffectiveColors } from "@/hooks/public/useEffectiveColors";
import type { Page, Section } from "@/types/page";

// Helper for title/subtitle alignment classes
const getAlignmentClasses = (alignment?: "left" | "center" | "right") => {
  switch (alignment) {
    case "center": return "text-center";
    case "right": return "text-right";
    default: return "text-left";
  }
};
import { useStyleSettings } from "@/hooks/public/useStyleSettings";
import { usePublicStyles } from "@/hooks/public/usePublicStyles";
import { usePublicLanguage } from "@/hooks/public/usePublicLanguage";
import { useDocumentHead } from "@/hooks/public/useDocumentHead";
import { renderSectionContent } from "@/lib/public/sectionRenderer";
import { NavigationHeader } from "@/components/public/NavigationHeader";
import { FooterSection } from "@/components/public/FooterSection";
import { SectionWrapper } from "@/components/public/sections/SectionWrapper";
import { BottomCTA } from "@/components/public/BottomCTA";
import { FloatingCTA } from "@/components/public/FloatingCTA";
import { useCTAHandlers } from "@/components/public/landing/useCTAHandlers";
import { renderSectionsWithLayout } from "@/components/public/renderSectionsWithLayout";
import { supabase } from "@/lib/supabase/externalClient";

interface SectionPageProps {
  page?: Page;
  isPreview?: boolean;
  previewSlug?: string;
  previewLanguage?: string;
  onPreviewNavigate?: (slug: string | null) => void;
  onSectionClick?: (sectionId: string) => void;
  onBlogNavigate?: (slug: string) => void;
}

const SectionPage = ({
  page: pageProp,
  isPreview = false,
  previewSlug,
  previewLanguage,
  onPreviewNavigate,
  onSectionClick,
  onBlogNavigate,
}: SectionPageProps) => {
  const params = useParams<{ slug: string }>();
  const slug = previewSlug || params.slug;
  const [fetchedPage, setFetchedPage] = useState<Page | null>(null);
  const [section, setSection] = useState<Section | null>(null);
  const [loading, setLoading] = useState(!pageProp);
  const [notFound, setNotFound] = useState(false);

  const page = pageProp || fetchedPage;

  useEffect(() => {
    if (pageProp) return;

    const fetchPage = async () => {
      setLoading(true);

      const { data, error } = await supabase
        .from("pages")
        .select("*")
        .limit(1)
        .single();

      if (error || !data) {
        setNotFound(true);
        setLoading(false);
        return;
      }

      setFetchedPage(data as Page);
      setLoading(false);
    };

    fetchPage();
  }, [pageProp]);

  // Match section from page data (works for both prop and fetched data)
  useEffect(() => {
    if (!page || !slug) return;
    const sections: Section[] = (page.sections as Section[]) || [];
    const matchedSection = sections.find(
      (s) => s.show && s.page_slug === slug && (
        s.navigation_mode === "page" ||
        (s.navigation_mode === "hidden" && s.hidden_location === "page")
      )
    );
    if (!matchedSection) {
      if (!pageProp) setNotFound(true);
      setSection(null);
    } else {
      setSection(matchedSection);
    }
  }, [page, slug, pageProp]);

  // Scroll to hash target before first paint (prevents flash of page top)
  useHashScroll(!loading && !!section);

  // Multi-language support
  const {
    currentLanguage,
    setLanguage,
    enabledLanguages,
    getTranslatedPage,
  } = usePublicLanguage({ page: page || {} as Partial<Page>, forcedLanguage: previewLanguage });

  // Get translated page for SEO
  const translatedPage = page ? getTranslatedPage() : null;
  const defaultLanguage = page?.default_language || "en";

  // CRITICAL: Hooks must be called unconditionally before any returns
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

  const { handleBottomCTA, handleFloatingCTA } = useCTAHandlers({
    page: page || ({} as Page),
    isPreview,
  });

  // Document head with language-aware SEO
  useDocumentHead({
    title: section?.label 
      ? `${section.label} | ${translatedPage?.seo_title || translatedPage?.title || ""}` 
      : translatedPage?.seo_title || translatedPage?.title,
    description: section?.description || translatedPage?.seo_description,
    favicon: page?.favicon,
    ogTitle: section?.label || translatedPage?.og_title || translatedPage?.title,
    ogDescription: section?.description || translatedPage?.og_description || translatedPage?.seo_description,
    ogImage: translatedPage?.og_image,
    ogImageAlt: translatedPage?.og_image_alt,
    canonicalUrl: page?.canonical_url
      ? `${page.canonical_url.replace(/\/+$/, '')}/${slug}`
      : undefined,
    robotsIndex: page?.robots_index,
    robotsFollow: page?.robots_follow,
    twitterCardType: page?.twitter_card_type,
    // Multi-language SEO
    enabledLanguages,
    defaultLanguage,
    currentLanguage,
    // Dynamic font loading
    fontHeading: styleSettings.fontHeading,
    fontBody: styleSettings.fontBody,
    // Mobile browser address bar color
    themeColor: toCSS(colors.background),
  });

  // Handle loading and error states after hooks
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <SDCLoader size="lg" showText />
      </div>
    );
  }

  if (notFound || !page || !section) {
    if (isPreview) {
      return (
        <div className="min-h-screen flex items-center justify-center" style={{ backgroundColor: toCSS(colors.background), color: toCSS(colors.text) }}>
          <p>Section not found: /{slug}</p>
        </div>
      );
    }
    return <NotFound />;
  }

  // All visible sections for navigation
  const allVisibleSections = (page.sections || [])
    .filter((s: Section) => s.show)
    .sort((a: Section, b: Section) => a.sort_order - b.sort_order);

  // Find hidden sections that should appear on this page (below main section)
  const childHiddenSections = (page.sections || [])
    .filter((s: Section) =>
      s.show &&
      s.navigation_mode === "hidden" &&
      s.hidden_location === "parent" &&
      s.hidden_parent_id === section.id
    )
    .sort((a: Section, b: Section) => a.sort_order - b.sort_order);

  const renderContent = (sectionData: Section) => {
    return renderSectionContent({
      section: sectionData,
      pageId: page.id,
      pageTitle: page.title,
      effectiveColors: colors,
      isPreview,
      onBlogNavigate,
    });
  };

  // Unified section renderer with divider props and standardized ID
  const renderSectionHelper = (sectionData: Section, globalIndex: number, isMainSection: boolean = false) => (
    <SectionWrapper
      key={sectionData.id}
      id={String(sectionData.id)}
      layout={sectionData.layout || "card"}
      backgroundType={sectionData.background_type || "default"}
      backgroundColor={sectionData.background_color}
      gradientStart={sectionData.gradient_start}
      gradientEnd={sectionData.gradient_end}
      backgroundImage={sectionData.background_image}
      backgroundVideo={sectionData.background_video}
      overlayOpacity={sectionData.overlay_opacity ?? 50}
      primaryColor={toCSS(colors.primary)}
      cardColor={toCSS(colors.cardBg)}
      textColor={toCSS(colors.text)}
      index={globalIndex}
      borderRadius={getBorderRadiusValue()}
      boxShadow={getShadowValue()}
      glowColor={toCSS(colors.glow)}
      glowEnabled={page.card_glow_enabled !== false}
      cardEffectStyle={page.card_effect_style}
      cardStyle={sectionData.card_style}
      dividerType={sectionData.divider_type}
      dividerColor={sectionData.divider_color ? toCSS(sectionData.divider_color) : toCSS(colors.background)}
      dividerIntensity={sectionData.divider_intensity}
      isPreview={isPreview}
      onEditSection={onSectionClick}
    >
      {isMainSection ? (
        <h1
          className={`text-2xl sm:text-3xl md:text-4xl font-bold ${sectionData.description ? 'mb-3' : 'mb-6'} ${getAlignmentClasses(sectionData.title_alignment)} ${getSectionAnimationClass()} ${getAnimationSpeedClass()}`}
          style={{
            animationDelay: '0s',
            fontFamily: `'${styleSettings.fontHeading}', system-ui, sans-serif`,
            ...(sectionData.title_color ? { color: sectionData.title_color } : {}),
          }}
        >
          {sectionData.label}
        </h1>
      ) : (
        <h2
          className={`text-xl sm:text-2xl md:text-3xl font-bold ${sectionData.description ? 'mb-2' : 'mb-6'} ${getAlignmentClasses(sectionData.title_alignment)} ${getSectionAnimationClass()} ${getAnimationSpeedClass()}`}
          style={{
            animationDelay: '0s',
            fontFamily: `'${styleSettings.fontHeading}', system-ui, sans-serif`,
            ...(sectionData.title_color ? { color: sectionData.title_color } : {}),
          }}
        >
          {sectionData.label}
        </h2>
      )}
      {sectionData.description && (
        <p
          className={`${isMainSection ? 'text-base sm:text-lg md:text-xl' : 'text-sm sm:text-base md:text-lg'} opacity-80 mb-6 ${getAlignmentClasses(sectionData.title_alignment)} ${getSectionAnimationClass()} ${getAnimationSpeedClass()}`}
          style={{ animationDelay: '0.05s', ...(sectionData.subtitle_color ? { color: sectionData.subtitle_color } : {}) }}
          dangerouslySetInnerHTML={{ __html: parseSimpleMarkdown(sectionData.description) }}
        />
      )}
      <div
        className={`${getSectionAnimationClass()} ${getAnimationSpeedClass()}`}
        style={{ animationDelay: '0.1s' }}
      >
        {renderContent(sectionData)}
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
        // Full set of CSS custom properties for consistent styling
        '--background': toHSLValues(colors.background),
        '--foreground': toHSLValues(colors.text),
        '--card': toHSLValues(colors.cardBg),
        '--card-foreground': toHSLValues(colors.text),
        '--primary': toHSLValues(colors.primary),
        '--primary-foreground': toHSLValues(colors.buttonText) || '0 0% 100%',
        '--muted': toHSLValues(colors.cardBg),
        '--muted-foreground': toHSLValues(colors.secondaryText),
        '--secondary': toHSLValues(colors.secondary),
        '--secondary-foreground': toHSLValues(colors.buttonText) || '0 0% 20%',
        '--accent': toHSLValues(colors.accent),
        '--accent-foreground': toHSLValues(colors.buttonText) || '0 0% 100%',
        '--border': toHSLValues(colors.border),
        '--input': toHSLValues(colors.border),
        '--glow-color': toCSS(colors.glow),
        '--border-radius-card': getBorderRadiusValue(),
        '--shadow-card-custom': getShadowValue(),
        '--primary-color': toCSS(colors.primary),
        '--link-color': toCSS(colors.link),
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
        currentLanguage={currentLanguage}
        enabledLanguages={enabledLanguages}
        onLanguageChange={setLanguage}
        isPreview={isPreview}
        onPreviewNavigate={onPreviewNavigate}
      />

      <div className="pt-8">
        {renderSectionsWithLayout({
          sections: [section, ...childHiddenSections],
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
          renderSection: (s, idx) => renderSectionHelper(s, idx, idx === 0),
          renderSectionContent: renderContent,
          isPreview,
          onSectionClick,
        })}
      </div>

      {page.show_bottom_cta !== false && page.bottom_cta_all_pages && (page.bottom_cta_label || page.main_cta_label) && (
        <BottomCTA
          ctaLabel={page.bottom_cta_label || page.main_cta_label || ""}
          onCTAClick={handleBottomCTA}
          primaryColor={toCSS(colors.accent)}
          buttonTextColor={colors.buttonText}
          animationType={styleSettings.ctaAnimationType}
          buttonStyle={styleSettings.buttonStyle}
          gradientEnd={toCSS(colors.gradientEnd)}
          heading={page.bottom_cta_heading || "Ready to Join?"}
          description={page.bottom_cta_description || "Don't miss out on this amazing experience. Secure your spot now!"}
          bgType={page.bottom_cta_bg_type || "default"}
          bgColor={page.bottom_cta_bg_color || "#1F2937"}
          bgGradientStart={page.bottom_cta_bg_gradient_start || "#3B82F6"}
          bgGradientEnd={page.bottom_cta_bg_gradient_end || "#8B5CF6"}
          bgImage={page.bottom_cta_bg_image}
        />
      )}

      {page.show_floating_cta && page.floating_cta_all_pages && (page.floating_cta_label || page.main_cta_label) && (
        <FloatingCTA
          ctaLabel={page.floating_cta_label || page.main_cta_label || ""}
          onCTAClick={handleFloatingCTA}
          primaryColor={toCSS(colors.accent)}
          buttonTextColor={colors.buttonText}
          animationType={styleSettings.ctaAnimationType}
          buttonStyle={styleSettings.buttonStyle}
          gradientEnd={toCSS(colors.gradientEnd)}
        />
      )}

      <FooterSection
        page={page}
        effectiveColorFooterBg={colors.footerBg}
        effectiveColorBorder={colors.border}
        effectiveColorSecondaryText={colors.secondaryText}
        effectiveColorLink={colors.link}
        effectiveColorPrimary={colors.primary}
        effectiveColorText={colors.text}
        fontHeading={styleSettings.fontHeading}
        isPreview={isPreview}
        onPreviewNavigate={onPreviewNavigate}
      />
    </div>
  );
};

export default SectionPage;
