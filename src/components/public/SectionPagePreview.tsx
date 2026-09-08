/**
 * @file SectionPagePreview.tsx
 * @description Renders a single section as its own page (navigation_mode="page").
 * Full page layout: NavigationHeader → section content → FooterSection.
 */

import { useMemo, useCallback } from "react";
import { toCSS } from "@/lib/colors";
import { buildThemeVars } from "@/lib/public/theme-vars";
import { parseSimpleMarkdown } from "@/lib/public/simple-markdown";
import { toPlainText } from "@/lib/public/rich-text";
import { getTitleSizeClasses } from "@/lib/public/title-heading";
import { SafeHtml } from "@/components/shared/SafeHtml";
import { RichTextContent } from "@/components/shared/RichTextContent";
import { useEffectiveColors } from "@/hooks/public/use-effective-colors";
import { useStyleSettings } from "@/hooks/public/use-style-settings";
import { usePublicStyles } from "@/hooks/public/use-public-styles";
import { usePublicLanguage } from "@/hooks/public/use-public-language";
import { useDocumentHead } from "@/hooks/public/use-document-head";
import { subPageHeadFields, isAdvancedSeoEnabled, resolveSubPageCanonical } from "@/lib/public/subpage-head";
import { buildLanguageSwitcherSlots } from "./navigation/language-switcher-slots";
import { SectionWrapper } from "./SectionWrapper";
import { SectionRenderer } from "./sections/SectionRenderer";
import { CardGridRow } from "./CardGridRow";
import { AddSectionGap } from "./AddSectionGap";
import { getCardGridColumns, getCardSpan, isSpacerSection } from "@/lib/section-layout-matrix";
import { pricingCardMaxWidthClass } from "@/lib/public/pricing-layout";
import { FooterSection } from "./FooterSection";
import { CookieConsent } from "./CookieConsent";
import { CookieBanner } from "./CookieBanner";
import { NavigationHeader } from "./navigation/NavigationHeader";
import { PreviewNavProvider } from "./PreviewNavContext";
import { PublicLanguageProvider } from "./PublicLanguageContext";
import { SiteBaseUrlProvider } from "./SiteBaseUrlContext";
import { BottomCTA } from "./BottomCTA";
import { FloatingCTA } from "./FloatingCTA";
import { useCTAHandlers } from "@/hooks/public/use-cta-handlers";
import { resolveInheritedCta } from "@/lib/public/cta-link";
import { normalizeButtonStyle } from "@/schemas/button";
import type { Page, Section, EffectiveColors, StyleSettings } from "@/types";

function getAlignmentClasses(alignment?: "left" | "center" | "right"): string {
  switch (alignment) {
    case "center": return "text-center";
    case "right":  return "text-right";
    default:       return "text-left";
  }
}

interface SectionPagePreviewProps {
  page: Page | null;
  slug: string;
  /** Editor preview mode. `false` (default) on the exported/published site so
   *  nav links use native anchors instead of the in-iframe click interception. */
  isPreview?: boolean;
  previewLanguage?: string;
  /** Editor-only: switch the editor's active language when the preview's picker is used, keeping
   *  the picker and the editor language selector in sync. */
  onPreviewLanguageChange?: (lang: string) => void;
  onPreviewNavigate?: (path: string | null) => void;
  onBlogNavigate?: (slug: string) => void;
  onSectionClick?: (sectionId: string) => void;
  /** Editor-only: insert a new section after `afterSectionId`. Renders the
   *  inter-section "+" gaps; omitted on the published site. */
  onAddSectionAfter?: (afterSectionId: string, overrides?: Partial<Section>) => void;
  /** Editor-only: commit a card's new span (1 or 2 slots) from the resize handle. */
  onCardSpanChange?: (sectionId: string, span: 1 | 2) => void;
}

function renderSectionContent(
  section: Section,
  page: Page,
  colors: EffectiveColors,
  styleSettings: StyleSettings,
  isPreview: boolean,
  cardColumns?: number,
  onBlogNavigate?: (slug: string) => void,
) {
  return (
    <SectionRenderer
      section={section}
      effectiveColors={colors}
      styleSettings={styleSettings}
      page={page}
      pageId={page.id}
      pageTitle={toPlainText(page.title)}
      isPreview={isPreview}
      cardColumns={cardColumns}
      onBlogNavigate={onBlogNavigate}
    />
  );
}

export function SectionPagePreview({
  page: rawPage,
  slug,
  isPreview = false,
  previewLanguage,
  onPreviewLanguageChange,
  onPreviewNavigate,
  onBlogNavigate,
  onSectionClick,
  onAddSectionAfter,
  onCardSpanChange,
}: SectionPagePreviewProps) {
  // Resolve the page to the selected language (see PublicLanding for details).
  const { getTranslatedPage, currentLanguage, enabledLanguages, setLanguage } = usePublicLanguage({
    page: rawPage,
    forcedLanguage: previewLanguage,
  });
  const page = useMemo(
    () => (rawPage ? getTranslatedPage() : null),
    [rawPage, getTranslatedPage],
  );

  const colors = useEffectiveColors(page ?? {});

  // Show the language picker in the editor preview too (navbar + floating were previously
  // invisible here), so a user can see exactly what publishes. In preview the picker drives the
  // EDITOR's language (onPreviewLanguageChange) so it stays in sync with the editor's language
  // selector. See language-switcher-slots.
  const langSlots = buildLanguageSwitcherSlots({
    page: page ?? {},
    enabledLanguages,
    currentLanguage: previewLanguage ?? currentLanguage,
    onLanguageChange: onPreviewLanguageChange ?? setLanguage,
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
    buttonGradientStart: page?.button_gradient_start,
    buttonGradientEnd: page?.button_gradient_end,
  });

  const { handleBottomCTA, handleFloatingCTA } = useCTAHandlers({
    page: page ?? ({} as Page),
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

  const sections = useMemo(
    () => page?.sections ?? [],
    [page],
  );

  const allVisibleSections = useMemo(
    () => sections.filter((s) => s.show).sort((a, b) => a.sort_order - b.sort_order),
    [sections],
  );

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

  // Per-sub-page SEO <head>. This is what gives each exported sub-page its own
  // title / description (the exported SPA renders this component, which is the only
  // place a sub-page's head is set). `page` is already language-resolved, so its
  // sections carry translation-merged content. Runs inside the preview iframe's own
  // document in the editor, and against the page document on the published site.
  const headFields = subPageHeadFields(page ?? ({} as Page), mainSection);
  // Mirror the live `/:slug` route: a sub-page can opt out of indexing via its
  // metadata page-node `noindex` flag (only when Advanced SEO is enabled). This is
  // the only place the exported/published SPA sets a sub-page's robots meta.
  const mainSectionContent =
    mainSection?.type === "metadata"
      ? (mainSection.content as Record<string, unknown> | undefined)
      : undefined;
  const subPageNoindex =
    isAdvancedSeoEnabled(mainSectionContent) && mainSectionContent?.noindex === true;
  useDocumentHead({
    // In the editor, this renders via createPortal into the preview iframe, so the
    // hook's `document` is the parent editor doc — never mutate it there. Only the
    // published site (isPreview=false) sets the real <head>.
    enabled: !isPreview,
    title: headFields.title,
    description: headFields.description,
    favicon: page?.favicon,
    ogTitle: headFields.ogTitle,
    ogDescription: headFields.ogDescription,
    ogImage: page?.seo_image,
    ogImageAlt: page?.og_image_alt,
    canonicalUrl: resolveSubPageCanonical(page ?? undefined, mainSectionContent, slug),
    robotsIndex: subPageNoindex ? false : page?.robots_index,
    robotsFollow: page?.robots_follow,
    twitterCardType: page?.twitter_card_type,
    enabledLanguages,
    defaultLanguage: rawPage?.default_language || "en",
    currentLanguage,
    fontHeading: styleSettings.fontHeading,
    fontBody: styleSettings.fontBody,
    themeColor: toCSS(colors.background),
  });

  const renderWrappedSection = useCallback(
    (section: Section, resolvedPage: Page, collapseTop = false) => {
      // Spacer card: no title/subtitle/content, always borderless.
      const isEmpty = isSpacerSection(section.type);
      return (
      <SectionWrapper
        key={section.id}
        id={section.id}
        layout={section.layout}
        backgroundType={section.background_type ?? "default"}
        backgroundColor={section.background_color}
        gradientStart={section.gradient_start}
        gradientEnd={section.gradient_end}
        backgroundImage={section.background_image}
        backgroundImageMobile={section.background_image_mobile}
        backgroundVideo={section.background_video}
        overlayOpacity={section.overlay_opacity ?? 50}
        cardBackgroundType={section.card_background_type}
        cardBackgroundColor={section.card_background_color}
        cardGradientStart={section.card_gradient_start}
        cardGradientEnd={section.card_gradient_end}
        cardBackgroundImage={section.card_background_image}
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
        cardEffectStyle={resolvedPage.card_effect_style}
        cardStyle={isEmpty ? "borderless" : section.card_style}
        cardMaxWidthClass={section.type === "pricing" ? pricingCardMaxWidthClass(section.content) : undefined}
        isPreview={isPreview}
        onEditSection={onSectionClick}
        entranceClass={getSectionAnimationClass()}
        speedClass={getAnimationSpeedClass()}
        spacingToNext={section.spacing_to_next}
        collapseTop={collapseTop}
      >
        {!isEmpty && (
          <>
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
              {renderSectionContent(section, resolvedPage, colors, styleSettings, isPreview, undefined, onBlogNavigate)}
            </div>
          </>
        )}
      </SectionWrapper>
      );
    },
    [colors, styleSettings, getBorderRadiusValue, getShadowValue, getSectionAnimationClass, getAnimationSpeedClass, isPreview, onSectionClick, onBlogNavigate],
  );

  const renderHalfContent = useCallback(
    (section: Section, cardColumns: number | undefined, resolvedPage: Page) =>
      renderSectionContent(section, resolvedPage, colors, styleSettings, isPreview, cardColumns, onBlogNavigate),
    [colors, styleSettings, isPreview, onBlogNavigate],
  );

  if (!page) return null;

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

  const resolvedPage = page;
  // A "metadata" page-node anchor renders nothing; drop it from the body and emit a
  // lightweight page <h1> from its label (metadataHeader below), mirroring SectionPage.
  const anchorIsMetadata = mainSection.type === "metadata";
  // Per-page overrides live in the metadata page-node's content bag. Campaign
  // landings can hide the shared nav header / footer on this page only.
  const nodeContent = mainSection.content as { hide_nav?: boolean; hide_footer?: boolean };
  const hideNav = anchorIsMetadata && nodeContent.hide_nav === true;
  const hideFooter = anchorIsMetadata && nodeContent.hide_footer === true;
  const allSections = anchorIsMetadata ? [...childSections] : [mainSection, ...childSections];
  const elements: React.ReactNode[] = [];
  // Editor-only: inserting in a sub-page gap must link the new section as a
  // child of this page's main section, otherwise it would land on the main page.
  const childOverrides: Partial<Section> = {
    navigation_mode: "hidden",
    hidden_location: "parent",
    hidden_parent_id: mainSection.id,
  };
  const pushGap = (controlling: Section) => {
    // Suppress the inline "Add section" spacer after a section that chose
    // "minimal" spacing, so the editor preview reflects the true flush
    // (pb-0 + pt-0) layout instead of the fixed 48px gap.
    if (isPreview && onAddSectionAfter && controlling.spacing_to_next !== "minimal") {
      elements.push(
        <AddSectionGap
          key={`add-gap-${controlling.id}`}
          onClick={() => { onAddSectionAfter(controlling.id, childOverrides); }}
        />,
      );
    }
  };
  let i = 0;
  // Controlling section of the previously-emitted block (plain section = itself;
  // card row = its last card); "minimal" spacing collapses the next block's top.
  let prevControlling: Section | null = null;

  while (i < allSections.length) {
    const section = allSections[i];
    if (!section) {
      i++;
      continue;
    }
    const collapseTop = prevControlling?.spacing_to_next === "minimal";
    const cols = getCardGridColumns(section.layout);
    if (cols) {
      // Pack consecutive same-layout cards into one row by *span units* (a wide
      // card takes 2 of N slots), stopping before the row overflows.
      const group: Section[] = [section];
      let units = getCardSpan(section.card_span, cols);
      let j = i + 1;
      while (j < allSections.length) {
        const next = allSections[j];
        if (!next || next.layout !== section.layout) break;
        const nextSpan = getCardSpan(next.card_span, cols);
        if (units + nextSpan > cols) break;
        group.push(next);
        units += nextSpan;
        j++;
      }
      const capturedPage = resolvedPage;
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
          cardEffectStyle={resolvedPage.card_effect_style}
          getSectionAnimationClass={getSectionAnimationClass}
          getAnimationSpeedClass={getAnimationSpeedClass}
          renderSection={(s, cardColumns) => renderHalfContent(s, cardColumns, capturedPage)}
          isPreview={isPreview}
          onSectionClick={onSectionClick}
          onCardSpanChange={onCardSpanChange}
          collapseTop={collapseTop}
        />,
      );
      pushGap(group[group.length - 1] ?? section);
      prevControlling = group[group.length - 1] ?? section;
      i = j;
    } else {
      elements.push(renderWrappedSection(section, resolvedPage, collapseTop));
      pushGap(section);
      prevControlling = section;
      i++;
    }
  }

  return (
    <PreviewNavProvider value={onPreviewNavigate ?? null}>
    <SiteBaseUrlProvider value={page.canonical_url ?? null}>
    <PublicLanguageProvider value={currentLanguage}>
    <div
      className="min-h-screen"
      style={{
        overflowX: "clip",
        backgroundColor: toCSS(colors.background),
        color: toCSS(colors.text),
        // Theme CSS variables — shared with PublicLanding / SectionPage via
        // buildThemeVars so the preview matches published output exactly (this
        // is where --shadow-card-custom / --border-radius-card used to be lost).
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

      {/* Canonical (SEO) page <h1> for a metadata-anchored sub-page. A metadata node
          is structural-only, so this heading is ALWAYS visually hidden (sr-only); the
          visible title comes from the content sections below (each with its own eye icon). */}
      <main>
      {anchorIsMetadata && (
        <SafeHtml
          as="h1"
          html={parseSimpleMarkdown(mainSection.label)}
          className="sr-only"
        />
      )}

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
          animationType={styleSettings.animationStyle === "none" ? "none" : styleSettings.bottomCtaAnimationType}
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
          animationType={styleSettings.animationStyle === "none" ? "none" : styleSettings.floatingCtaAnimationType}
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

      {/* Consent UI ships only when a tracker does — no tracker, nothing to consent to — and
          never in the editor preview: no real tracker runs there, and mounting the consent
          dialog in the live-preview tree makes it re-render on every edit for no benefit. */}
      {!isPreview &&
        (page.posthog_enabled === true || page.meta_pixel_enabled === true || page.google_tags_enabled === true) &&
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
    </PublicLanguageProvider>
    </SiteBaseUrlProvider>
    </PreviewNavProvider>
  );
}
