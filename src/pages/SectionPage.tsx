import { useParams } from "react-router";
import { useState, useEffect, useMemo, useCallback } from "react";
import { getSupabaseClient } from "@/lib/supabase/client";
import { fetchPage as fetchFullPage } from "@/lib/supabase/queries";
import { LoadingScreen } from "@/components/shared/LoadingScreen";
import NotFound from "./NotFound";
import { toCSS } from "@/lib/colors";
import { buildThemeVars } from "@/lib/public/theme-vars";
import { parseSimpleMarkdown } from "@/lib/public/simple-markdown";
import { richTextHtml, toPlainText } from "@/lib/public/rich-text";
import { richTextContentClass } from "@/components/shared/rich-text-classes";
import { SafeHtml } from "@/components/shared/SafeHtml";
import { useEffectiveColors } from "@/hooks/public/use-effective-colors";
import { useStyleSettings } from "@/hooks/public/use-style-settings";
import { usePublicStyles } from "@/hooks/public/use-public-styles";
import { useDocumentHead } from "@/hooks/public/use-document-head";
import { useSchemaOrg } from "@/hooks/public/use-schema-org";
import { useHashScroll } from "@/hooks/public/use-hash-scroll";
import { usePublicLanguage } from "@/hooks/public/use-public-language";
import { useCTAHandlers } from "@/hooks/public/use-cta-handlers";
import { resolveInheritedCta } from "@/lib/public/cta-link";
import { subPageHeadFields, isAdvancedSeoEnabled, resolveSubPageCanonical } from "@/lib/public/subpage-head";
import { SectionWrapper } from "@/components/public/SectionWrapper";
import { SectionRenderer } from "@/components/public/sections/SectionRenderer";
import { CardGridRow } from "@/components/public/CardGridRow";
import { getCardGridColumns } from "@/lib/section-layout-matrix";
import { NavigationHeader } from "@/components/public/navigation/NavigationHeader";
import { FooterSection } from "@/components/public/FooterSection";
import { CookieConsent } from "@/components/public/CookieConsent";
import { CookieBanner } from "@/components/public/CookieBanner";
import { PublicLanguageProvider } from "@/components/public/PublicLanguageContext";
import { SiteBaseUrlProvider } from "@/components/public/SiteBaseUrlContext";
import { BottomCTA } from "@/components/public/BottomCTA";
import { FloatingCTA } from "@/components/public/FloatingCTA";
import { buildLanguageSwitcherSlots } from "@/components/public/navigation/language-switcher-slots";
import { normalizeButtonStyle } from "@/schemas/button";
import type { Page, Section } from "@/types";

function getAlignmentClasses(alignment?: "left" | "center" | "right"): string {
  switch (alignment) {
    case "center": return "text-center";
    case "right":  return "text-right";
    default:       return "text-left";
  }
}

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
  const [loading, setLoading] = useState(!pageProp);
  const [notFound, setNotFound] = useState(false);

  const page = pageProp || fetchedPage;

  useEffect(() => {
    if (pageProp) return;
    const supabase = getSupabaseClient();

    const loadPage = async () => {
      setLoading(true);

      // Resolve the OWNING page from the section whose page_slug matches the URL.
      // page_slug lives inside the section's `design` jsonb, so we filter on
      // `design->>page_slug`. A plain limit(1) on pages_v2 returned an arbitrary
      // page (wrong whenever more than one page exists); resolving via the section
      // loads the page that actually contains this sub-page. We then hydrate via
      // the get_full_page RPC + adapter so the section nav fields are unpacked and
      // the sections are joined.
      const idResult = await supabase
        .from("sections")
        .select("page_id")
        .eq("design->>page_slug", slug)
        .limit(1)
        .single();
      const pageId = (idResult.data as { page_id?: string } | null)?.page_id;

      if (idResult.error || !pageId) {
        setNotFound(true);
        setLoading(false);
        return;
      }

      const hydrated = await fetchFullPage(pageId);
      if (!hydrated) {
        setNotFound(true);
        setLoading(false);
        return;
      }

      setFetchedPage(hydrated);
      setLoading(false);
    };

    void loadPage();
    // `slug` drives the section lookup, so re-fetch when it changes (e.g. a
    // client-side navigation between sub-pages keeps this component mounted).
  }, [pageProp, slug]);

  const sections = useMemo(() => page?.sections ?? [], [page]);

  const mainSection = useMemo(
    () =>
      sections.find(
        (s) =>
          s.page_slug === slug &&
          s.show &&
          (s.navigation_mode === "page" ||
            (s.navigation_mode === "hidden" && s.hidden_location === "page")),
      ),
    [sections, slug],
  );

  const childSections = useMemo(() => {
    if (!mainSection) return [];
    return sections
      .filter(
        (s) =>
          s.show &&
          s.navigation_mode === "hidden" &&
          s.hidden_location === "parent" &&
          s.hidden_parent_id === mainSection.id,
      )
      .sort((a, b) => a.sort_order - b.sort_order);
  }, [sections, mainSection]);

  useHashScroll(!loading && !!mainSection);

  const {
    currentLanguage,
    setLanguage,
    enabledLanguages,
    getTranslatedPage,
  } = usePublicLanguage({ page, forcedLanguage: previewLanguage });

  const translatedPage = page ? getTranslatedPage() : null;
  const defaultLanguage = page?.default_language || "en";

  // Per-sub-page SEO: prefer the page-node's own seo_title / seo_description
  // (translation-merged via translatedPage), then the synthesized label/description,
  // then the global page SEO. Resolve the main section from the *translated* page so
  // the label/description used in the head respect the current language.
  const translatedMainSection = translatedPage?.sections?.find(
    (s) =>
      s.page_slug === slug &&
      s.show &&
      (s.navigation_mode === "page" ||
        (s.navigation_mode === "hidden" && s.hidden_location === "page")),
  );
  const headFields = subPageHeadFields(
    translatedPage ?? ({} as Page),
    translatedMainSection,
  );

  const colors = useEffectiveColors(page ?? {});

  // Single source of truth for the language picker placement (see language-switcher-slots).
  // Sub-pages have no hero, so a "hero" placement simply doesn't render here.
  const langSlots = buildLanguageSwitcherSlots({
    page: page ?? {},
    enabledLanguages,
    currentLanguage,
    onLanguageChange: setLanguage,
    colors: {
      navText: toCSS(colors.navText),
      nav: toCSS(colors.nav),
      text: toCSS(colors.text),
      background: toCSS(colors.background),
    },
  });
  const styleSettings = useStyleSettings(page ?? {});

  const {
    getAnimationSpeedClass,
    getSectionAnimationClass,
    getBorderRadiusValue,
    getShadowValue,
  } = usePublicStyles(styleSettings, {
    accent: colors.accent,
    primary: colors.primary,
    gradientStart: colors.gradientStart,
    gradientEnd: colors.gradientEnd,
    buttonText: colors.buttonText,
  });

  const { handleBottomCTA, handleFloatingCTA } = useCTAHandlers({
    page: page || ({} as Page),
    isPreview,
    onPreviewNavigate,
  });

  // Bottom / floating CTAs inherit the main CTA when their own target is blank.
  const bottomCta = resolveInheritedCta(
    page?.bottom_cta_type, page?.bottom_cta_target, page?.main_cta_type, page?.main_cta_target,
  );
  const floatingCta = resolveInheritedCta(
    page?.floating_cta_type, page?.floating_cta_target, page?.main_cta_type, page?.main_cta_target,
  );

  // A sub-page can opt out of indexing on its own route via the metadata page-node's
  // `noindex` flag (campaign/ads landings), overriding the site-wide `robots_index`.
  // Only honored when Advanced SEO is enabled for the page.
  const mainSectionContent =
    mainSection?.type === "metadata"
      ? (mainSection.content as Record<string, unknown> | undefined)
      : undefined;
  const subPageNoindex =
    isAdvancedSeoEnabled(mainSectionContent) && mainSectionContent?.noindex === true;

  useDocumentHead({
    title: headFields.title,
    description: headFields.description,
    favicon: page?.favicon,
    ogTitle: headFields.ogTitle,
    ogDescription: headFields.ogDescription,
    ogImage: translatedPage?.seo_image,
    ogImageAlt: translatedPage?.og_image_alt,
    canonicalUrl: resolveSubPageCanonical(page ?? undefined, mainSectionContent, slug),
    robotsIndex: subPageNoindex
      ? false
      : page != null ? (page as unknown as Record<string, unknown>).robots_index as boolean | undefined : undefined,
    robotsFollow: page != null ? (page as unknown as Record<string, unknown>).robots_follow as boolean | undefined : undefined,
    twitterCardType: page?.twitter_card_type,
    enabledLanguages,
    defaultLanguage,
    currentLanguage,
    fontHeading: styleSettings.fontHeading,
    fontBody: styleSettings.fontBody,
    themeColor: toCSS(colors.background),
  });

  useSchemaOrg({
    page: translatedPage,
    logo: colors.logo,
    currentLanguage,
    enabledLanguages,
    enabled: !isPreview,
  });

  const allVisibleSections = useMemo(
    () => sections.filter((s) => s.show).sort((a, b) => a.sort_order - b.sort_order),
    [sections],
  );

  const renderSectionContentNode = useCallback(
    (section: Section, cardColumns?: number) => (
      <SectionRenderer
        section={section}
        effectiveColors={colors}
        styleSettings={styleSettings}
        page={page ?? undefined}
        pageId={page?.id || ""}
        pageTitle={toPlainText(page?.title)}
        isPreview={isPreview}
        cardColumns={cardColumns}
        onBlogNavigate={onBlogNavigate}
      />
    ),
    [colors, styleSettings, page, isPreview, onBlogNavigate],
  );

  const renderWrappedSection = useCallback(
    (sectionData: Section, isMainSection = false, collapseTop = false) => (
      <SectionWrapper
        key={sectionData.id}
        id={sectionData.id}
        layout={sectionData.layout}
        backgroundType={sectionData.background_type ?? "default"}
        backgroundColor={sectionData.background_color}
        gradientStart={sectionData.gradient_start}
        gradientEnd={sectionData.gradient_end}
        backgroundImage={sectionData.background_image}
        backgroundImageMobile={sectionData.background_image_mobile}
        backgroundVideo={sectionData.background_video}
        overlayOpacity={sectionData.overlay_opacity ?? 50}
        cardBackgroundType={sectionData.card_background_type}
        cardBackgroundColor={sectionData.card_background_color}
        cardGradientStart={sectionData.card_gradient_start}
        cardGradientEnd={sectionData.card_gradient_end}
        cardBackgroundImage={sectionData.card_background_image}
        cardBackgroundVideo={sectionData.card_background_video}
        cardOverlayOpacity={sectionData.card_overlay_opacity ?? 50}
        cardHideBorder={sectionData.card_hide_border}
        primaryColor={toCSS(colors.primary)}
        cardColor={toCSS(colors.cardBg)}
        textColor={toCSS(colors.text)}
        borderRadius={getBorderRadiusValue()}
        boxShadow={getShadowValue()}
        borderColor={toCSS(colors.border)}
        dividerType={sectionData.divider_type as "none" | "wave" | "slant" | "curve" | "triangle" | "glow" | "shadow" | undefined}
        dividerColor={sectionData.divider_color ? toCSS(sectionData.divider_color) : toCSS(colors.background)}
        dividerIntensity={sectionData.divider_intensity}
        glowColor={toCSS(colors.glow)}
        cardEffectStyle={page?.card_effect_style}
        cardStyle={sectionData.card_style}
        isPreview={isPreview}
        onClick={onSectionClick ? () => { onSectionClick(sectionData.id); } : undefined}
        entranceClass={getSectionAnimationClass()}
        speedClass={getAnimationSpeedClass()}
        spacingToNext={sectionData.spacing_to_next}
        collapseTop={collapseTop}
      >
        <SafeHtml
          as={isMainSection ? "h1" : "h2"}
          html={parseSimpleMarkdown(sectionData.label)}
          className={`${isMainSection ? 'text-2xl sm:text-3xl md:text-4xl' : 'text-xl sm:text-2xl md:text-3xl'} font-bold ${sectionData.show_subtitle !== false && sectionData.description ? (isMainSection ? 'mb-3' : 'mb-2') : 'mb-6'} ${getAlignmentClasses(sectionData.title_alignment)} ${getSectionAnimationClass()} ${getAnimationSpeedClass()} ${sectionData.show_title === false ? 'sr-only' : ''}`}
          style={{
            animationDelay: '0s',
            fontFamily: `'${styleSettings.fontHeading}', system-ui, sans-serif`,
            color: toCSS(sectionData.title_color || colors.heading),
          }}
        />
        {sectionData.description && (
          <SafeHtml
            mode="permissive"
            html={richTextHtml(sectionData.description)}
            className={`${richTextContentClass} ${isMainSection ? 'text-base sm:text-lg md:text-xl' : 'text-sm sm:text-base md:text-lg'} opacity-80 mb-6 ${getAlignmentClasses(sectionData.title_alignment)} ${getSectionAnimationClass()} ${getAnimationSpeedClass()} ${sectionData.show_subtitle === false ? 'sr-only' : ''}`}
            style={sectionData.subtitle_color ? { color: toCSS(sectionData.subtitle_color) } : undefined}
          />
        )}
        <div
          className={`${getSectionAnimationClass()} ${getAnimationSpeedClass()}`}
          style={{ animationDelay: '0.1s' }}
        >
          {renderSectionContentNode(sectionData)}
        </div>
      </SectionWrapper>
    ),
    [colors, styleSettings, page, isPreview, getBorderRadiusValue, getShadowValue, getSectionAnimationClass, getAnimationSpeedClass, onSectionClick, renderSectionContentNode],
  );

  if (loading) {
    return <LoadingScreen />;
  }

  if (notFound || !page || !mainSection) {
    if (isPreview) {
      return (
        <div
          className="min-h-screen flex items-center justify-center"
          style={{ backgroundColor: toCSS(colors.background), color: toCSS(colors.text) }}
        >
          <p>Section not found: /{slug}</p>
        </div>
      );
    }
    return <NotFound />;
  }

  // When the sub-page anchor is a "metadata" page node it renders nothing, so it
  // is dropped from the visual body and the page <h1> is emitted from its label in
  // a lightweight header below (see metadataHeader). A legacy content anchor keeps
  // the old behaviour: it renders as the first titled card (isMainSection → <h1>).
  const anchorIsMetadata = mainSection.type === "metadata";
  // Per-page overrides live in the metadata page-node's content bag. Campaign
  // landings can hide the shared nav header / footer on this page only.
  const nodeContent = mainSection.content as { hide_nav?: boolean; hide_footer?: boolean };
  const hideNav = anchorIsMetadata && nodeContent.hide_nav === true;
  const hideFooter = anchorIsMetadata && nodeContent.hide_footer === true;
  const bodySections = anchorIsMetadata ? childSections : [mainSection, ...childSections];
  const elements: React.ReactNode[] = [];
  let i = 0;
  // Controlling section of the previously-emitted block (plain section = itself;
  // card row = its last card); "minimal" spacing collapses the next block's top.
  let prevControlling: Section | null = null;

  while (i < bodySections.length) {
    const section = bodySections[i];
    if (!section) {
      i++;
      continue;
    }
    const collapseTop = prevControlling?.spacing_to_next === "minimal";
    const cols = getCardGridColumns(section.layout);
    if (cols) {
      const group: Section[] = [section];
      let j = i + 1;
      while (j < bodySections.length && bodySections[j]?.layout === section.layout && group.length < cols) {
        const next = bodySections[j];
        if (next) group.push(next);
        j++;
      }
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
          cardEffectStyle={page.card_effect_style}
          getSectionAnimationClass={getSectionAnimationClass}
          getAnimationSpeedClass={getAnimationSpeedClass}
          renderSection={(s, cardColumns) => renderSectionContentNode(s, cardColumns)}
          isPreview={isPreview}
          onSectionClick={onSectionClick}
          collapseTop={collapseTop}
        />,
      );
      prevControlling = group[group.length - 1] ?? section;
      i = j;
    } else {
      elements.push(renderWrappedSection(section, !anchorIsMetadata && i === 0, collapseTop));
      prevControlling = section;
      i++;
    }
  }

  // Canonical (SEO) page <h1> for a metadata-anchored sub-page. A metadata node is
  // structural-only, so this heading is ALWAYS visually hidden (sr-only) — it just
  // guarantees the page has one <h1>. The visible page title comes from the content
  // sections below, each controlled by its own show_title (eye icon).
  const metadataHeader = anchorIsMetadata ? (
    <SafeHtml
      as="h1"
      html={parseSimpleMarkdown(mainSection.label)}
      className="sr-only"
    />
  ) : null;

  return (
    <PublicLanguageProvider value={currentLanguage}>
    <SiteBaseUrlProvider value={page.canonical_url ?? null}>
    <div
      className="min-h-screen"
      style={{
        overflowX: 'clip',
        backgroundColor: toCSS(colors.background),
        color: toCSS(colors.text),
        // Theme CSS variables — shared with PublicLanding / SectionPagePreview
        // via buildThemeVars so the three renderers can't drift apart.
        ...buildThemeVars(colors, {
          borderRadius: getBorderRadiusValue(),
          shadow: getShadowValue(),
          fontHeading: styleSettings.fontHeading,
        }),
        fontFamily: `'${styleSettings.fontBody}', system-ui, sans-serif`,
      } as React.CSSProperties}
    >
      {!hideNav && (
        <NavigationHeader
          logo={colors.logo}
          logoAlt={page.logo_alt}
          sections={allVisibleSections}
          backgroundColor={toCSS(colors.nav)}
          textColor={toCSS(colors.navText)}
          primaryColor={toCSS(colors.primary)}
          {...(langSlots.navbarProps ?? {})}
          isPreview={isPreview}
          onPreviewNavigate={onPreviewNavigate}
        />
      )}

      <main className="pt-8">
        {metadataHeader}
        {elements}
      </main>

      {page.show_bottom_cta !== false && page.bottom_cta_all_pages && (page.bottom_cta_label || page.main_cta_label) && (
        <BottomCTA
          label={page.bottom_cta_label || page.main_cta_label || ""}
          ctaType={bottomCta.type}
          ctaTarget={bottomCta.target}
          sections={page.sections ?? []}
          onCTAClick={handleBottomCTA}
          primaryColor={toCSS(colors.accent)}
          buttonTextColor={colors.buttonText}
          animationType={styleSettings.ctaAnimationType}
          buttonStyle={normalizeButtonStyle(page.bottom_cta_style) ?? styleSettings.buttonStyle}
          gradientStart={toCSS(page.button_gradient_start ?? colors.gradientStart)}
          gradientEnd={toCSS(page.button_gradient_end ?? colors.gradientEnd)}
          gradientDirection={styleSettings.gradientDirection}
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
          label={page.floating_cta_label || page.main_cta_label || ""}
          ctaType={floatingCta.type}
          ctaTarget={floatingCta.target}
          sections={page.sections ?? []}
          onCTAClick={handleFloatingCTA}
          primaryColor={toCSS(colors.accent)}
          buttonTextColor={colors.buttonText}
          animationType={styleSettings.ctaAnimationType}
          buttonStyle={normalizeButtonStyle(page.floating_cta_style) ?? styleSettings.buttonStyle}
          gradientStart={toCSS(page.button_gradient_start ?? colors.gradientStart)}
          gradientEnd={toCSS(page.button_gradient_end ?? colors.gradientEnd)}
          gradientDirection={styleSettings.gradientDirection}
        />
      )}

      {langSlots.floatingNode}

      {!hideFooter && (
      <FooterSection
        page={page}
        languageSwitcher={langSlots.footerNode}
        effectiveColorFooterBg={toCSS(colors.footerBg)}
        effectiveColorBorder={toCSS(colors.border)}
        effectiveColorSecondaryText={toCSS(colors.secondaryText)}
        effectiveColorLink={toCSS(colors.link)}
        effectiveColorPrimary={toCSS(colors.primary)}
        effectiveColorText={toCSS(colors.text)}
        fontHeading={styleSettings.fontHeading}
        isPreview={isPreview}
        onPreviewNavigate={onPreviewNavigate}
      />
      )}

      {/* Consent UI ships only when a tracker does — no tracker, nothing to consent to. */}
      {(page.posthog_enabled === true || page.meta_pixel_enabled === true || page.google_tags_enabled === true) &&
        page.cookie_consent_enabled !== false && (
        <>
          <CookieConsent
            effectiveColorPrimary={toCSS(colors.primary)}
            effectiveColorFooterBg={toCSS(colors.footerBg)}
            effectiveColorBorder={toCSS(colors.border)}
            effectiveColorText={toCSS(colors.text)}
            effectiveColorSecondaryText={toCSS(colors.secondaryText)}
            effectiveColorButtonText={toCSS(colors.buttonText)}
            footerTextOverride={page.color_footer_text}
            privacyPolicyUrl={page.privacy_policy_url}
            analyticsEnabled={page.posthog_enabled === true}
            marketingEnabled={page.meta_pixel_enabled === true || page.google_tags_enabled === true}
          />
          <CookieBanner
            effectiveColorPrimary={toCSS(colors.primary)}
            effectiveColorFooterBg={toCSS(colors.footerBg)}
            effectiveColorBorder={toCSS(colors.border)}
            effectiveColorText={toCSS(colors.text)}
            effectiveColorSecondaryText={toCSS(colors.secondaryText)}
            effectiveColorButtonText={toCSS(colors.buttonText)}
            footerTextOverride={page.color_footer_text}
            privacyPolicyUrl={page.privacy_policy_url}
            bannerText={page.cookie_banner_text}
          />
        </>
      )}
    </div>
    </SiteBaseUrlProvider>
    </PublicLanguageProvider>
  );
};

export default SectionPage;
