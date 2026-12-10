/**
 * @file PublicLanding.tsx
 * @description Main landing page renderer — orchestrates hero, sections, footer, CTAs.
 * Groups consecutive same-layout card-grid sections into CardGridRow, renders all visible sections.
 */

import { useMemo, useCallback } from "react";
import { toCSS } from "@/lib/colors";
import { cn } from "@/lib/utils";
import { buildBottomCtaProps, buildFloatingCtaProps } from "@/lib/public/cta-props";
import { useEffectiveColors } from "@/hooks/public/use-effective-colors";
import { useStyleSettings } from "@/hooks/public/use-style-settings";
import { usePublicStyles } from "@/hooks/public/use-public-styles";
import { usePublicLanguage } from "@/hooks/public/use-public-language";
import { useSchemaOrg } from "@/hooks/public/use-schema-org";
import { useThemeFonts } from "@/hooks/public/use-theme-fonts";
import { useHashScroll } from "@/hooks/public/use-hash-scroll";
import { useCTAHandlers } from "@/hooks/public/use-cta-handlers";
import { renderSectionContent } from "./section-render-content";
import { buildSectionBlocks } from "./build-section-blocks";
import { PageChrome } from "./PageChrome";
import { BottomCTA } from "./BottomCTA";
import { FloatingCTA } from "./FloatingCTA";
import { buildLanguageSwitcherSlots } from "./navigation/language-switcher-slots";
import { HeroSection } from "./hero/HeroSection";
import { AppMenu } from "./AppMenu";
import { AppFooter } from "./AppFooter";
import { AppScoreboard } from "./AppScoreboard";
import { AppHighlight } from "./AppHighlight";
import { HeroBackground } from "./hero/HeroBackground";
import { withRenderableTypes } from "@/lib/public/app-config";
import { AppConfigProvider, useBuiltAppConfig } from "./AppConfigContext";
import { scheduleFromSections } from "@/lib/public/schedule";
import { appBackendFromPage } from "@/lib/public/app-backend-public";
import { findHighlightSection, readHighlight } from "@/lib/public/app-highlight";
import { toPlainText } from "@/lib/public/rich-text";
import { SafeHtml } from "@/components/shared/SafeHtml";
import { parseSimpleMarkdown } from "@/lib/public/simple-markdown";
import { pageHasVisibleH1 } from "@/lib/public/page-h1";
import { isHeroEffectivelyVisible } from "@/lib/public/hero-visibility";
import { mainPageSections, publishedSections } from "@/lib/public/section-navigation";
import type { Page, Section } from "@/types";


// Overlay home: in the installed app (standalone) the menu is pinned to the bottom
// of the screen; in a web browser it follows the highlight and the spacer takes the
// leftover height instead, so no empty band opens above the menu.
// Literal class strings: Tailwind only generates classes it can read in the source.
const OVERLAY_MENU_PUSH = "mt-auto [@media(display-mode:browser)]:mt-2";
const OVERLAY_WEB_SPACER = "hidden [@media(display-mode:browser)]:block [@media(display-mode:browser)]:flex-1";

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

  const styleSettings = useStyleSettings(page ?? {});
  // Load brand fonts on the main page. The prerendered home shell bakes only the
  // Google Fonts preconnect (scaffold.ts) and PublicLanding — unlike the sub-page
  // renderer (SectionPagePreview) — never called useDocumentHead, so `/` shipped
  // with system fonts while `/:slug` loaded the brand faces. Disabled in the editor
  // preview so it never writes into the editor's own <head>.
  useThemeFonts({
    enabled: !isPreview,
    fontHeading: styleSettings.fontHeading,
    fontBody: styleSettings.fontBody,
  });
  const {
    getAnimationSpeedClass,
    getSectionAnimationClass,
    getBorderRadiusValue,
    getShadowValue,
    getGradientStyle,
  } = usePublicStyles(styleSettings, {
    accent: colors.accent,
    primary: colors.primary,
    gradientStart: colors.gradientStart,
    gradientEnd: colors.gradientEnd,
    buttonText: colors.buttonText,
    buttonGradientStart: page?.button_gradient_start,
    buttonGradientEnd: page?.button_gradient_end,
  });

  // Bottom / floating CTA click actions — shared with the sub-page renderers via
  // useCTAHandlers (scroll in-preview, internal sub-page nav in preview,
  // whatsapp/url in production). The hook resolves CTA inheritance itself; the
  // bottomCta/floatingCta consts below stay for the button DISPLAY props.
  const { handleBottomCTA, handleFloatingCTA } = useCTAHandlers({
    page: page ?? ({} as Page),
    isPreview,
    onPreviewNavigate,
  });

  const sections = useMemo(
    () => page?.sections ?? [],
    [page],
  );

  // Page nodes are structural-only and render nothing on the main page. They stay in
  // `allVisibleSections` (the nav source) but never reach the render loop or the hero.
  // App-only types render nothing outside app mode, so they leave no empty wrapper.
  const sortedSections = useMemo(
    () => withRenderableTypes(mainPageSections(sections), page ?? {}),
    [sections, page],
  );

  // Structured data for the HOME route: the FAQPage block is built from the sections
  // this page renders (`sortedSections`), matching the baked head in route-head.ts.
  useSchemaOrg({
    page,
    routeSections: sortedSections,
    logo: colors.logo,
    currentLanguage,
    enabledLanguages,
    enabled: !isPreview,
  });

  // The nav source: app-only types that render nothing (app mode off) get no nav link either.
  const allVisibleSections = useMemo(
    () => withRenderableTypes(publishedSections(sections).sort((a, b) => a.sort_order - b.sort_order), page ?? {}),
    [sections, page],
  );

  const renderHalfContent = useCallback(
    (section: Section, cardColumns: number | undefined, resolvedPage: Page) =>
      renderSectionContent(section, resolvedPage, colors, styleSettings, isPreview, cardColumns, onBlogNavigate),
    [colors, styleSettings, isPreview, onBlogNavigate],
  );

  const sectionElements = useMemo(() => {
    if (!page) return [];
    return buildSectionBlocks(sortedSections, page, {
      colors,
      styleSettings,
      isPreview,
      getBorderRadiusValue,
      getShadowValue,
      getSectionAnimationClass,
      getAnimationSpeedClass,
      renderSection: renderHalfContent,
      onSectionClick,
      onBlogNavigate,
      onAddSectionAfter,
      onCardSpanChange,
      // Hero hidden OR effectively empty (all content flags off) → first section
      // sits flush under the navbar (no empty band).
      collapseFirstTop: !isHeroEffectivelyVisible(page),
    });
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
    isPreview,
    onSectionClick,
    onBlogNavigate,
    onAddSectionAfter,
    onCardSpanChange,
  ]);

  // When the visitor arrives at "/#section-<id>" (e.g. a top-nav link to a
  // main-page section clicked from a subpage), scroll to that section on load.
  // Only in the standalone/exported render — the hook reads the parent
  // window.location.hash / document, which is meaningless inside the editor
  // preview iframe.
  useHashScroll(!isPreview && !!page);

  // Teams & scores: the scoreboard's teams come from the page's schedule, built once
  // per sections identity (not on every render).
  // The page's app config: resolved once here and shared with PageChrome and every section (AppConfigContext).
  const appConfig = useBuiltAppConfig(page);
  const scoreFeatures = appConfig?.app;
  const scoreTeams = scoreFeatures?.teams === true;
  const scoreMySchedule = scoreFeatures?.mySchedule === true;
  const scoreSchedule = useMemo(
    () => (scoreTeams ? scheduleFromSections(sections, { teams: true, mySchedule: scoreMySchedule, language: currentLanguage }) : null),
    [scoreTeams, scoreMySchedule, sections, currentLanguage],
  );
  // The editor preview reads the live scoreboard from the festival backend (if the page
  // has a valid one) so it shows the same points the installed app does; the exported
  // app has no backend here (null) and polls its own /api/live-scores instead.
  const scorePreview = useMemo(
    () => (isPreview && page ? appBackendFromPage(page) : null),
    [isPreview, page],
  );

  if (!page || !appConfig) return null;

  // CTA display props (label + inheritance + colors + animation + background) come
  // from the shared builders so the home page and every sub-page render the SAME
  // CTA for the same page — see src/lib/public/cta-props.ts.
  const bottomCtaProps = buildBottomCtaProps(page, colors, styleSettings);
  const floatingCtaProps = buildFloatingCtaProps(page, colors, styleSettings);

  // App mode: the home page is the app's main screen — the hero followed by a menu
  // of the site's pages. Sections, the bottom CTA and the navbar (the menu IS the
  // navigation here) are not rendered on home; sub-pages render as usual.
  const app = appConfig.app;
  const appMode = app.enabled;
  const heroVisible = isHeroEffectivelyVisible(page);
  // "overlay": one full-screen screen — the hero background fills it, hero text on
  // top, menu (and the compact footer) at the bottom. Needs a visible hero.
  const appOverlay = appMode && app.homeLayout === "overlay" && heroVisible;
  const compactFooterInOverlay = appOverlay && app.footerStyle === "compact";

  const appHero = heroVisible ? (
    <HeroSection
      // Overlay: the whole screen fades into the background (below), so the hero's
      // own bottom shadow divider would draw a hard band mid-screen — drop it.
      page={appOverlay ? { ...page, hero_shadow_enabled: false } : page}
      effectiveColors={colors}
      styleSettings={styleSettings}
      sortedSections={[]}
      showScrollIndicator={false}
      isPreview={isPreview}
      languageSwitcher={langSlots.heroNode}
      // Overlay: a tighter top so logo · points · competition logo · menu fit one phone screen.
      {...(appOverlay ? { showBackground: false, heightClassName: "min-h-0", topPaddingClassName: "pt-6" } : {})}
    />
  ) : (
    page.title && (
      <SafeHtml as="h1" html={parseSimpleMarkdown(page.title)} className="sr-only" />
    )
  );
  // Teams & scores: the team points sit above the menu as a row of cards.
  const showScoreboard = !!scoreSchedule && scoreSchedule.teams.length > 0;
  const appScoreboard = showScoreboard
    ? (
      <AppScoreboard
        schedule={scoreSchedule}
        scoresHidden={app.scoresHidden}
        hiddenImage={app.scoresHiddenImage}
        hiddenOrder={app.scoresHiddenOrder}
        livePreview={scorePreview ? { backend: scorePreview } : null}
        // Overlay: tuck the cards up into the hero's bottom padding so they sit
        // just under the logo / caption instead of a band below it.
        className={appOverlay ? "-mt-12 pt-4" : undefined}
      />
    )
    : null;
  // Under the points: the home page's Highlight section (its switched-on buttons,
  // else its logo). Without one, the logo an older page set in Schedule → Teams,
  // which only ever showed with the scoreboard.
  const highlightSection = findHighlightSection(sortedSections);
  const highlight = highlightSection
    ? readHighlight(highlightSection.content)
    : showScoreboard && scoreSchedule.competitionLogo
      ? { logo: scoreSchedule.competitionLogo, logoAlt: scoreSchedule.competitionLogoAlt, buttons: [] }
      : null;
  const appHighlight = highlight && (highlight.buttons.length || highlight.logo)
    ? (
      <AppHighlight
        highlight={highlight}
        sections={page.sections}
        logoFallbackAlt={toPlainText(page.tagline ?? "") || undefined}
        className={appScoreboard ? "pt-4" : "pt-6"}
      />
    )
    : null;
  // Overlay: the scoreboard and highlight stay right under the hero (logo ·
  // points · highlight) and, in the installed app, the menu is pushed to the
  // bottom of the screen; otherwise they sit directly above the menu. In a web
  // browser (a tall window) that push opened a big empty band between the
  // highlight buttons and the menu, so there the menu follows the highlight and
  // the leftover space goes below it, above the footer (OVERLAY_WEB_SPACER).
  const appMenu = (
    <div className={appOverlay ? OVERLAY_MENU_PUSH : undefined}>
      {!appOverlay && appScoreboard}
      {!appOverlay && appHighlight}
      <AppMenu
        page={page}
        sections={allVisibleSections}
        effectiveColors={colors}
        styleSettings={styleSettings}
        menuStyle={app.menuStyle}
        menuDepth={app.menuDepth}
        className={cn((appScoreboard || appHighlight) && (appOverlay ? "pt-1" : "pt-2"), appOverlay && "pb-4")}
      />
    </div>
  );

  const appModeMain = appOverlay ? (
    <div data-app-home="overlay" className="relative flex min-h-[100svh] flex-col overflow-hidden">
      <div className="absolute inset-0">
        <HeroBackground
          page={page}
          effectiveHeroImage={colors.heroImage}
          effectiveHeroImageMobile={colors.heroImageMobile}
          effectiveColorHeroOverlay={toCSS(colors.heroOverlay)}
          effectiveColorPrimary={colors.primary}
          effectiveColorGradientEnd={colors.gradientEnd}
          getGradientStyle={getGradientStyle}
        />
        {/* Fade into the page background so the menu + footer stay readable. */}
        <div
          aria-hidden="true"
          className="absolute inset-0"
          style={{ background: `linear-gradient(to bottom, transparent 35%, ${toCSS(colors.background)} 100%)` }}
        />
      </div>
      <div className="relative z-10 flex flex-1 flex-col">
        {appHero}
        {appScoreboard}
        {appHighlight}
        {appMenu}
        <div aria-hidden="true" data-app-web-spacer className={OVERLAY_WEB_SPACER} />
        {compactFooterInOverlay && <AppFooter page={page} />}
      </div>
    </div>
  ) : (
    <>
      {appHero}
      {appMenu}
    </>
  );

  return (
    <AppConfigProvider value={appConfig}>
    <PageChrome
      page={page}
      colors={colors}
      styleSettings={styleSettings}
      allVisibleSections={allVisibleSections}
      currentLanguage={currentLanguage}
      isPreview={isPreview}
      onPreviewNavigate={onPreviewNavigate}
      previewNavValue={isPreview ? (onPreviewNavigate ?? null) : null}
      langSlots={langSlots}
      getBorderRadiusValue={getBorderRadiusValue}
      getShadowValue={getShadowValue}
      hideNav={appMode}
      hideFooter={compactFooterInOverlay}
      appScreen={appMode ? "home" : undefined}
      mainChildren={appMode ? appModeMain : (
        <>
          {!isHeroEffectivelyVisible(page) ? (
            // Main hero hidden or effectively empty (all content flags off, e.g. a
            // custom hero is built as a content section, or nothing is enabled).
            // Keep the canonical page <h1> for SEO — visually hidden (sr-only) — but
            // skip it when a content section already renders a visible h1, so the page
            // never ends up with two H1s. JSON-LD and meta tags are page-level and
            // therefore unaffected. Mirrors the fallback in SectionPagePreview.tsx.
            !pageHasVisibleH1(sortedSections) && page.title && (
              <SafeHtml
                as="h1"
                html={parseSimpleMarkdown(page.title)}
                className="sr-only"
              />
            )
          ) : (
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
          )}

          {sectionElements}

          {page.show_bottom_cta !== false && bottomCtaProps.label && (
            <BottomCTA {...bottomCtaProps} onCTAClick={handleBottomCTA} />
          )}
        </>
      )}
      floatingCta={
        page.show_floating_cta && floatingCtaProps.label && (
          <FloatingCTA {...floatingCtaProps} onCTAClick={handleFloatingCTA} />
        )
      }
    />
    </AppConfigProvider>
  );
}
