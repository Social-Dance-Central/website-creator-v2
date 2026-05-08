/**
 * @file index.tsx
 * @description Main public-facing landing page component.
 * Renders the full page with hero, sections, CTAs, and footer.
 * Supports multi-language content display.
 */

import { useState, useEffect } from "react";
import { toCSS, toHSLValues } from "@/lib/public/colorUtils";
import { useEffectiveColors } from "@/hooks/public/useEffectiveColors";
import { useStyleSettings } from "@/hooks/public/useStyleSettings";
import { usePublicStyles } from "@/hooks/public/usePublicStyles";
import { usePublicLanguage } from "@/hooks/public/usePublicLanguage";
import { useDocumentHead } from "@/hooks/public/useDocumentHead";
import { useHashScroll } from "@/hooks/public/useHashScroll";
import { NavigationHeader } from "../NavigationHeader";
import { HeroSection } from "../HeroSection";
import { FooterSection } from "../FooterSection";
import { BottomCTA } from "../BottomCTA";
import { FloatingCTA } from "../FloatingCTA";
import { LanguageSwitcher, LanguageSwitcherStyle } from "../LanguageSwitcher";
import { FloatingLanguageSwitcher } from "../FloatingLanguageSwitcher";
import { getDefaultPage } from "./getDefaultPage";
import { useCTAHandlers } from "./useCTAHandlers";
import { useSchemaOrg } from "./useSchemaOrg";
import { useSectionRendering } from "./useSectionRendering";
import type { Page } from "@/types/page";

interface PublicLandingProps {
  page: Page | null;
  isPreview?: boolean;
  onPreviewNavigate?: (slug: string | null) => void;
  /** Optional: Force a specific language for preview mode */
  previewLanguage?: string;
  /** Callback when a section's edit button is clicked in preview mode */
  onSectionClick?: (sectionId: string) => void;
  /** Callback when a blog post is clicked in preview mode */
  onBlogNavigate?: (slug: string) => void;
}

export const PublicLanding = ({ page: pageProp, isPreview = false, onPreviewNavigate, previewLanguage, onSectionClick, onBlogNavigate }: PublicLandingProps) => {
  const [mounted, setMounted] = useState(false);
  
  // Use default page if none provided
  const basePage = pageProp || getDefaultPage();

  useEffect(() => {
    setMounted(true);
  }, []);

  // Scroll to hash target before first paint (prevents flash of page top)
  useHashScroll(mounted);

  // Multi-language support (with optional forced language for preview)
  const {
    currentLanguage,
    setLanguage,
    enabledLanguages,
    hasMultipleLanguages,
    getTranslatedPage,
  } = usePublicLanguage({ page: basePage, forcedLanguage: previewLanguage });

  // Get the translated page content
  const page = getTranslatedPage();
  const defaultLanguage = basePage.default_language || "en";

  // Hooks must be called unconditionally
  const colors = useEffectiveColors(page || {});
  const styleSettings = useStyleSettings(page || {});
  
  const {
    getAnimationSpeedClass,
    getSectionAnimationClass,
    getCtaAnimationClass,
    getBorderRadiusValue,
    getShadowValue,
    getGradientStyle,
    getButtonStyle,
  } = usePublicStyles(styleSettings, {
    accent: colors.accent,
    primary: colors.primary,
    gradientEnd: colors.gradientEnd,
    buttonText: colors.buttonText,
  });

  const { handleCTA, handleBottomCTA, handleFloatingCTA } = useCTAHandlers({ page, isPreview });
  
  // Schema.org with language support
  const schemas = useSchemaOrg({ 
    page, 
    logo: colors.logo,
    currentLanguage,
    enabledLanguages,
  });

  // Document head with translated content and language SEO
  useDocumentHead({
    title: page.seo_title || page.title || "Social Dance Central",
    description: page.seo_description,
    favicon: page.favicon,
    ogTitle: page.og_title || page.title,
    ogDescription: page.og_description || page.seo_description,
    ogImage: page.og_image,
    ogImageAlt: page.og_image_alt,
    canonicalUrl: page.canonical_url,
    robotsIndex: page.robots_index,
    robotsFollow: page.robots_follow,
    twitterCardType: page.twitter_card_type,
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
  const { sortedSections, allVisibleSections, renderSections } = useSectionRendering({
    page,
    colors,
    styleSettings,
    isPreview,
    onSectionClick,
    onBlogNavigate,
    getBorderRadiusValue,
    getShadowValue,
    getSectionAnimationClass,
    getAnimationSpeedClass,
  });

  // Language switcher configuration
  const languageSwitcherPosition = page.language_switcher_position || "navbar";
  const languageSwitcherStyle = (page.language_switcher_style || "dropdown") as LanguageSwitcherStyle;

  // Create language switcher element for different positions
  const createLanguageSwitcher = () => {
    if (!hasMultipleLanguages) return null;
    return (
      <LanguageSwitcher
        currentLanguage={currentLanguage}
        enabledLanguages={enabledLanguages}
        onLanguageChange={setLanguage}
        textColor={toCSS(colors.text)}
        backgroundColor={toCSS(colors.background)}
        displayStyle={languageSwitcherStyle}
      />
    );
  };

  if (!mounted) return null;

  return (
    <div 
      className="min-h-screen"
      style={{
        overflowX: 'clip',
        backgroundColor: toCSS(colors.background),
        color: toCSS(colors.text),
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
        '--color-primary': toCSS(colors.primary),
        '--link-color': toCSS(colors.link),
        '--font-heading': `'${styleSettings.fontHeading}'`,
        fontFamily: `'${styleSettings.fontBody}', system-ui, sans-serif`,
      } as React.CSSProperties}
    >
      {/* Schema.org JSON-LD */}
      {!isPreview && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(schemas),
          }}
        />
      )}
      <NavigationHeader
        logo={colors.logo}
        logoAlt={page.logo_alt}
        sections={allVisibleSections}
        backgroundColor={toCSS(colors.background)}
        textColor={toCSS(colors.text)}
        primaryColor={toCSS(colors.primary)}
        isPreview={isPreview}
        onPreviewNavigate={onPreviewNavigate}
        currentLanguage={currentLanguage}
        enabledLanguages={enabledLanguages}
        onLanguageChange={setLanguage}
        languageSwitcherPosition={languageSwitcherPosition}
        languageSwitcherStyle={languageSwitcherStyle}
      />

      <HeroSection
        page={page}
        effectiveHeroImage={colors.heroImage}
        effectiveColorHeroOverlay={colors.heroOverlay}
        effectiveColorPrimary={colors.primary}
        effectiveColorGradientEnd={colors.gradientEnd}
        effectiveColorBackground={colors.background}
        effectiveColorAccent={colors.accent}
        effectiveColorButtonText={colors.buttonText}
        fontHeading={styleSettings.fontHeading}
        animationStyle={styleSettings.animationStyle}
        sortedSections={sortedSections}
        getAnimationSpeedClass={getAnimationSpeedClass}
        getCtaAnimationClass={getCtaAnimationClass}
        getGradientStyle={getGradientStyle}
        getButtonStyle={getButtonStyle}
        handleCTA={handleCTA}
        languageSwitcher={languageSwitcherPosition === "hero" ? createLanguageSwitcher() : undefined}
      />

      {renderSections()}

      {page.show_bottom_cta !== false && (page.bottom_cta_label || page.main_cta_label) && (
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

      {page.show_floating_cta && (page.floating_cta_label || page.main_cta_label) && (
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

      {/* Floating Language Switcher (when position is floating) */}
      {languageSwitcherPosition === "floating" && hasMultipleLanguages && !isPreview && (
        <div>
          <FloatingLanguageSwitcher
            currentLanguage={currentLanguage}
            enabledLanguages={enabledLanguages}
            onLanguageChange={setLanguage}
            textColor={toCSS(colors.text)}
            backgroundColor={toCSS(colors.background)}
            displayStyle={languageSwitcherStyle}
          />
        </div>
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
        languageSwitcher={languageSwitcherPosition === "footer" ? createLanguageSwitcher() : undefined}
      />
    </div>
  );
};

// Re-export for backwards compatibility
/* eslint-disable react-refresh/only-export-components */
export { getDefaultPage } from "./getDefaultPage";
export { useCTAHandlers } from "./useCTAHandlers";
export { useSchemaOrg } from "./useSchemaOrg";
export { useSectionRendering } from "./useSectionRendering";
/* eslint-enable react-refresh/only-export-components */
