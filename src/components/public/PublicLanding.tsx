/**
 * @file PublicLanding.tsx
 * @description Main landing page renderer — orchestrates hero, sections, footer, CTAs.
 * Groups consecutive same-layout card-grid sections into CardGridRow, renders all visible sections.
 */

import { useMemo, useCallback } from "react";
import { toCSS } from "@/lib/colors";
import { buildThemeVars } from "@/lib/public/theme-vars";
import { parseSimpleMarkdown } from "@/lib/public/simple-markdown";
import { toPlainText } from "@/lib/public/rich-text";
import { getTitleSizeClasses } from "@/lib/public/title-heading";
import { SafeHtml } from "@/components/shared/SafeHtml";
import { RichTextContent } from "@/components/shared/RichTextContent";
import { normalizeUrl, internalPathSlug } from "@/lib/public/url-utils";
import { goToSection } from "@/lib/public/section-navigation";
import { resolveInheritedCta } from "@/lib/public/cta-link";
import { useEffectiveColors } from "@/hooks/public/use-effective-colors";
import { useStyleSettings } from "@/hooks/public/use-style-settings";
import { usePublicStyles } from "@/hooks/public/use-public-styles";
import { usePublicLanguage } from "@/hooks/public/use-public-language";
import { useSchemaOrg } from "@/hooks/public/use-schema-org";
import { useHashScroll } from "@/hooks/public/use-hash-scroll";
import { SectionWrapper } from "./SectionWrapper";
import { SectionRenderer } from "./sections/SectionRenderer";
import { CardGridRow } from "./CardGridRow";
import { AddSectionGap } from "./AddSectionGap";
import { getCardGridColumns, getCardSpan, isSpacerSection } from "@/lib/section-layout-matrix";
import { pricingCardMaxWidthClass } from "@/lib/public/pricing-layout";
import { FooterSection } from "./FooterSection";
import { BottomCTA } from "./BottomCTA";
import { FloatingCTA } from "./FloatingCTA";
import { buildLanguageSwitcherSlots } from "./navigation/language-switcher-slots";
import { CookieConsent } from "./CookieConsent";
import { CookieBanner } from "./CookieBanner";
import { NavigationHeader } from "./navigation/NavigationHeader";
import { HeroSection } from "./hero/HeroSection";
import { PreviewNavProvider } from "./PreviewNavContext";
import { PublicLanguageProvider } from "./PublicLanguageContext";
import { SiteBaseUrlProvider } from "./SiteBaseUrlContext";
import { usePreviewDocument } from "./PreviewDocumentContext";
import { normalizeButtonStyle } from "@/schemas/button";
import type { Page, Section, EffectiveColors, StyleSettings } from "@/types";

function getAlignmentClasses(alignment?: "left" | "center" | "right"): string {
  switch (alignment) {
    case "center": return "text-center";
    case "right":  return "text-right";
    default:       return "text-left";
  }
}


interface PublicLandingProps {
  page: Page | null;
  isPreview?: boolean;
  previewLanguage?: string;
  /** Editor-only: switch the editor's active language when the preview's picker is used, so the
   *  picker and the editor language stay in sync. Omitted on the published site (picker drives
   *  the public language state itself). */
  onPreviewLanguageChange?: (lang: string) => void;
  onPreviewNavigate?: (slug: string | null) => void;
  onSectionClick?: (sectionId: string) => void;
  /** Editor-only: insert a new section after `afterSectionId`. Renders the
   *  inter-section "+" gaps; omitted on the published site. */
  onAddSectionAfter?: (afterSectionId: string, overrides?: Partial<Section>) => void;
  /** Editor-only: commit a card's new span (1 or 2 slots) from the resize handle. */
  onCardSpanChange?: (sectionId: string, span: 1 | 2) => void;
  onBlogNavigate?: (slug: string) => void;
}

function renderContent(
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

export function PublicLanding({
  page: rawPage,
  isPreview = false,
  previewLanguage,
  onPreviewLanguageChange,
  onPreviewNavigate,
  onSectionClick,
  onAddSectionAfter,
  onCardSpanChange,
  onBlogNavigate,
}: PublicLandingProps) {
  // Resolve the page to the selected language: page fields + per-section
  // label/description/content merged, with fallback to defaults.
  const { getTranslatedPage, currentLanguage, enabledLanguages, setLanguage } = usePublicLanguage({
    page: rawPage,
    forcedLanguage: previewLanguage,
  });
  const page = useMemo(
    () => (rawPage ? getTranslatedPage() : null),
    [rawPage, getTranslatedPage],
  );

  const previewDoc = usePreviewDocument();
  const colors = useEffectiveColors(page ?? {});

  // Single source of truth for where/whether the language picker renders (navbar/hero/footer/
  // floating), gated on the master toggle + >1 language + non-hidden position.
  // In the editor preview the picker drives the EDITOR's language (onPreviewLanguageChange) so it
  // stays in sync with the editor's language selector; on the published site it drives the public
  // language state (setLanguage).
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

  useSchemaOrg({
    page,
    logo: colors.logo,
    currentLanguage,
    enabledLanguages,
    enabled: !isPreview,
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

  const sections = useMemo(
    () => page?.sections ?? [],
    [page],
  );

  const sortedSections = useMemo(
    () =>
      sections
        .filter((s) => {
          // Page nodes are structural-only and render nothing on the main page.
          // They must stay in `allVisibleSections` (the nav source) but never
          // reach the render loop or the hero here.
          if (s.type === "metadata") return false;
          if (!s.show) return false;
          if (s.navigation_mode === "page") return false;
          if (s.navigation_mode === "hidden") {
            return !s.hidden_location || s.hidden_location === "main";
          }
          return true;
        })
        .sort((a, b) => a.sort_order - b.sort_order),
    [sections],
  );

  const allVisibleSections = useMemo(
    () => sections.filter((s) => s.show).sort((a, b) => a.sort_order - b.sort_order),
    [sections],
  );

  const renderHalfContent = useCallback(
    (section: Section, cardColumns: number | undefined, resolvedPage: Page) =>
      renderContent(section, resolvedPage, colors, styleSettings, isPreview, cardColumns, onBlogNavigate),
    [colors, styleSettings, isPreview, onBlogNavigate],
  );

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
              {renderContent(section, resolvedPage, colors, styleSettings, isPreview, undefined, onBlogNavigate)}
            </div>
          </>
        )}
      </SectionWrapper>
      );
    },
    [colors, styleSettings, isPreview, getBorderRadiusValue, getShadowValue, getSectionAnimationClass, getAnimationSpeedClass, onSectionClick, onBlogNavigate],
  );

  const sectionElements = useMemo(() => {
    if (!page) return [];
    const resolvedPage = page;
    const elements: React.ReactNode[] = [];
    // Editor-only: a "+" gap after each top-level element lets the user insert
    // a new section at that exact spot (afterSectionId = last section above it).
    const pushGap = (controlling: Section) => {
      // Suppress the inline "Add section" spacer after a section that chose
      // "minimal" spacing, so the editor preview reflects the true flush
      // (pb-0 + pt-0) layout instead of the fixed 48px gap.
      if (isPreview && onAddSectionAfter && controlling.spacing_to_next !== "minimal") {
        elements.push(
          <AddSectionGap
            key={`add-gap-${controlling.id}`}
            onClick={() => { onAddSectionAfter(controlling.id); }}
          />,
        );
      }
    };
    let i = 0;
    // The section that controls the trailing gap of the previously-emitted block
    // (a plain section = itself; a card row = its last card). When it chose
    // "minimal" spacing, the next block collapses its top padding to sit flush.
    let prevControlling: Section | null = null;
    while (i < sortedSections.length) {
      const section = sortedSections[i];
      if (!section) {
        i++;
        continue;
      }
      const collapseTop = prevControlling?.spacing_to_next === "minimal";
      const cols = getCardGridColumns(section.layout);
      if (cols) {
        // Pack consecutive same-layout cards into one row by *span units* (a
        // wide card takes 2 of N slots), stopping before the row overflows.
        const group: Section[] = [section];
        let units = getCardSpan(section.card_span, cols);
        let j = i + 1;
        while (j < sortedSections.length) {
          const next = sortedSections[j];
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
    return elements;
  }, [
    page,
    sortedSections,
    colors,
    styleSettings,
    getBorderRadiusValue,
    getShadowValue,
    getSectionAnimationClass,
    getAnimationSpeedClass,
    renderHalfContent,
    renderWrappedSection,
    isPreview,
    onSectionClick,
    onAddSectionAfter,
    onCardSpanChange,
  ]);

  // When the visitor arrives at "/#section-<id>" (e.g. a top-nav link to a
  // main-page section clicked from a subpage), scroll to that section on load.
  // Only in the standalone/exported render — the hook reads the parent
  // window.location.hash / document, which is meaningless inside the editor
  // preview iframe.
  useHashScroll(!isPreview && !!page);

  if (!page) return null;

  const bottomCtaLabel = page.bottom_cta_label ?? page.main_cta_label ?? "";
  const floatingCtaLabel = page.floating_cta_label ?? page.main_cta_label ?? "";

  // Bottom / floating CTAs inherit the main CTA when their own target is blank
  // (type + target as a pair, so a blank target can't be paired with a mismatched type).
  const bottomCta = resolveInheritedCta(
    page.bottom_cta_type, page.bottom_cta_target, page.main_cta_type, page.main_cta_target,
  );
  const floatingCta = resolveInheritedCta(
    page.floating_cta_type, page.floating_cta_target, page.main_cta_type, page.main_cta_target,
  );

  // Shared CTA action for the hero / bottom / floating buttons.
  // - scroll-to-section: scrolls (works in preview too via the iframe document)
  // - in the editor preview: internal sub-page targets switch the preview pane;
  //   external destinations (external url / whatsapp) are intentionally not opened
  // - production: opens whatsapp / url in a new tab
  const runCta = (type: string | undefined, target: string | undefined) => {
    if (!target) return;
    if (type === "scroll-to-section") {
      goToSection(target, { sections, doc: previewDoc, isPreview, onPreviewNavigate });
      return;
    }
    if (isPreview) {
      const slug = internalPathSlug(target);
      if (onPreviewNavigate && type !== "whatsapp" && slug !== null) {
        onPreviewNavigate(slug || null);
      }
      return;
    }
    if (type === "whatsapp") {
      window.open(`https://wa.me/${target.replace(/[^0-9]/g, "")}`, "_blank");
    } else {
      window.open(normalizeUrl(target), "_blank");
    }
  };

  const handleBottomCTA = () => {
    runCta(bottomCta.type, bottomCta.target);
  };

  const handleFloatingCTA = () => {
    runCta(floatingCta.type, floatingCta.target);
  };

  return (
    <PreviewNavProvider value={isPreview ? (onPreviewNavigate ?? null) : null}>
    <SiteBaseUrlProvider value={page.canonical_url ?? null}>
    <PublicLanguageProvider value={currentLanguage}>
    <div
      className="min-h-screen"
      style={{
        overflowX: "clip",
        backgroundColor: toCSS(colors.background),
        color: toCSS(colors.text),
        // Theme CSS variables — shared with SectionPage / SectionPagePreview via
        // buildThemeVars so the three renderers can't drift apart.
        ...buildThemeVars(colors, {
          borderRadius: getBorderRadiusValue(),
          shadow: getShadowValue(),
          fontHeading: styleSettings.fontHeading,
        }),
        fontFamily: `'${styleSettings.fontBody}', system-ui, sans-serif`,
      } as React.CSSProperties}
    >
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

      <main>
      <HeroSection
        page={page}
        effectiveColors={colors}
        styleSettings={styleSettings}
        sortedSections={sortedSections}
        showScrollIndicator={page.show_hero_scroll_indicator ?? true}
        scrollIcon={page.hero_scroll_icon}
        isPreview={isPreview}
        languageSwitcher={langSlots.heroNode}
      />

      {sectionElements}

      {page.show_bottom_cta !== false && bottomCtaLabel && (
        <BottomCTA
          label={bottomCtaLabel}
          ctaType={bottomCta.type}
          ctaTarget={bottomCta.target}
          sections={sections}
          heading={page.bottom_cta_heading ?? "Ready to Join?"}
          description={page.bottom_cta_description ?? "Don't miss out on this amazing experience. Secure your spot now!"}
          bgType={page.bottom_cta_bg_type ?? "default"}
          bgColor={page.bottom_cta_bg_color ?? "#1F2937"}
          bgGradientStart={page.bottom_cta_bg_gradient_start ?? "var(--primary)"}
          bgGradientEnd={page.bottom_cta_bg_gradient_end ?? "var(--accent)"}
          bgImage={page.bottom_cta_bg_image}
          primaryColor={toCSS(colors.accent)}
          buttonTextColor={colors.buttonText}
          animationType={styleSettings.animationStyle === "none" ? "none" : styleSettings.bottomCtaAnimationType}
          buttonStyle={normalizeButtonStyle(page.bottom_cta_style) ?? styleSettings.buttonStyle}
          gradientStart={toCSS(page.button_gradient_start ?? colors.gradientStart)}
          gradientEnd={toCSS(page.button_gradient_end ?? colors.gradientEnd)}
          gradientDirection={styleSettings.gradientDirection}
          onCTAClick={handleBottomCTA}
        />
      )}
      </main>

      {page.show_floating_cta && floatingCtaLabel && (
        <FloatingCTA
          label={floatingCtaLabel}
          ctaType={floatingCta.type}
          ctaTarget={floatingCta.target}
          sections={sections}
          primaryColor={toCSS(colors.accent)}
          buttonTextColor={colors.buttonText}
          animationType={styleSettings.animationStyle === "none" ? "none" : styleSettings.floatingCtaAnimationType}
          buttonStyle={normalizeButtonStyle(page.floating_cta_style) ?? styleSettings.buttonStyle}
          gradientStart={toCSS(page.button_gradient_start ?? colors.gradientStart)}
          gradientEnd={toCSS(page.button_gradient_end ?? colors.gradientEnd)}
          gradientDirection={styleSettings.gradientDirection}
          onCTAClick={handleFloatingCTA}
        />
      )}

      {langSlots.floatingNode}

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
