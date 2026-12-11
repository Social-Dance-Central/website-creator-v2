/**
 * @file SectionPagePreview.tsx
 * @description Renders a single section as its own page (navigation_mode="page").
 * Full page layout: NavigationHeader → section content → FooterSection.
 */

import { useMemo, useCallback } from "react";
import { toCSS } from "@/lib/colors";
import { parseSimpleMarkdown } from "@/lib/public/simple-markdown";
import { hasPlainText } from "@/lib/public/rich-text";
import { SafeHtml } from "@/components/shared/SafeHtml";
import { useEffectiveColors } from "@/hooks/public/use-effective-colors";
import { useStyleSettings } from "@/hooks/public/use-style-settings";
import { usePublicStyles } from "@/hooks/public/use-public-styles";
import { usePublicLanguage } from "@/hooks/public/use-public-language";
import { useDocumentHead } from "@/hooks/public/use-document-head";
import { useSchemaOrg } from "@/hooks/public/use-schema-org";
import { useHashScroll } from "@/hooks/public/use-hash-scroll";
import { subPageHeadFields, isAdvancedSeoEnabled, resolveSubPageCanonical } from "@/lib/public/subpage-head";
import { buildLanguageSwitcherSlots } from "./navigation/language-switcher-slots";
import { renderSectionContent } from "./section-render-content";
import { buildSectionBlocks } from "./build-section-blocks";
import { PageChrome } from "./PageChrome";
import { BlogIndexContent } from "./blog/BlogIndexContent";
import { formatBlogDate, publishedBlogPostsNewestFirst } from "@/lib/public/blog-posts";
import { useBlogPosts } from "./blog/BlogPostsContext";
import { BottomCTA } from "./BottomCTA";
import { FloatingCTA } from "./FloatingCTA";
import { useCTAHandlers } from "@/hooks/public/use-cta-handlers";
import { buildBottomCtaProps, buildFloatingCtaProps } from "@/lib/public/cta-props";
import { findSubPageSection, parentPageSlug, publishedSections, subPageChildSections } from "@/lib/public/section-navigation";
import { pageHasVisibleH1 } from "@/lib/public/page-h1";
import { showsPageTitle, withRenderableTypes } from "@/lib/public/app-config";
import { useBuiltAppConfig } from "./AppConfigContext";
import { AppPageTitle } from "./AppPageTitle";
import type { Page, Section } from "@/types";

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
  const blogPosts = useBlogPosts();
  // Resolve the page to the selected language (see PublicLanding for details).
  const { getTranslatedPage, currentLanguage, enabledLanguages, setLanguage } = usePublicLanguage({
    page: rawPage,
    forcedLanguage: previewLanguage,
  });
  const page = useMemo(
    () => (rawPage ? getTranslatedPage() : null),
    [rawPage, getTranslatedPage],
  );
  // The page's app config, resolved once and shared with PageChrome and every section (AppConfigContext).
  const builtConfig = useBuiltAppConfig(page);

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

  const { handleCTA, handleBottomCTA, handleFloatingCTA } = useCTAHandlers({
    page: page ?? ({} as Page),
    isPreview,
    onPreviewNavigate,
  });

  const sections = useMemo(
    () => page?.sections ?? [],
    [page],
  );

  // The nav source: app-only types that render nothing (app mode off) get no nav link either.
  const allVisibleSections = useMemo(
    () => withRenderableTypes(publishedSections(sections).sort((a, b) => a.sort_order - b.sort_order), page ?? {}),
    [sections, page],
  );

  // The editor preview still shows a hidden page; the published site never does.
  const mainSection = useMemo(
    () => findSubPageSection(sections, slug, { includeHidden: isPreview }),
    [sections, slug, isPreview],
  );

  const childSections = useMemo(
    () => (mainSection ? subPageChildSections(sections, mainSection) : []),
    [sections, mainSection],
  );

  // Sections this sub-page renders (the anchor unless it is a structural metadata
  // node, then its hidden children) — also the source of the route's FAQPage JSON-LD.
  // App-only types render nothing outside app mode, so they leave no empty wrapper.
  const routeSections = useMemo(() => {
    if (!mainSection) return [];
    return withRenderableTypes(
      mainSection.type === "metadata" ? childSections : [mainSection, ...childSections],
      page ?? {},
    );
  }, [mainSection, childSections, page]);

  // Per-sub-page SEO <head>. This is what gives each exported sub-page its own
  // title / description (the exported SPA renders this component, which is the only
  // place a sub-page's head is set). `page` is already language-resolved, so its
  // sections carry translation-merged content. Runs inside the preview iframe's own
  // document in the editor, and against the page document on the published site.
  const headFields = subPageHeadFields(page ?? ({} as Page), mainSection);
  // Mirror the live `/:slug` route: a sub-page can opt out of indexing via its
  // metadata page-node `noindex` flag (only when Advanced SEO is enabled). This is
  // the only place the exported/published SPA sets a sub-page's robots meta.
  const mainSectionContent = mainSection?.type === "metadata" ? mainSection.content : undefined;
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
    ogImage: headFields.ogImage,
    ogImageAlt: headFields.ogImageAlt,
    canonicalUrl: resolveSubPageCanonical(page ?? undefined, mainSectionContent, slug),
    robotsIndex: subPageNoindex ? false : page?.robots_index,
    robotsFollow: page?.robots_follow,
    twitterCardType: page?.twitter_card_type,
    enabledLanguages,
    defaultLanguage: rawPage?.default_language || "en",
    currentLanguage,
    fontHeading: styleSettings.fontHeading,
    fontBody: styleSettings.fontBody,
    // App mode: the app's theme colour (@shared/app-identity), as the exported head and
    // the manifest set it — not the page background, which would undo it on sub-pages.
    themeColor: builtConfig && page?.app_mode === true ? builtConfig.app.themeColor : toCSS(colors.background),
  });
  // Structured data, exactly as the home shell emits it (single
  // [data-schema-org] tag, skipped in the editor preview). The hosted `/:slug`
  // route renders this component, so without it a sub-page would ship no JSON-LD.
  useSchemaOrg({
    page,
    routeSections,
    pageNode: mainSection,
    logo: colors.logo,
    currentLanguage,
    enabledLanguages,
    enabled: !isPreview,
  });
  // Deep links into a sub-page section ("/slug#section-<id>", emitted by
  // section-navigation) need the same ready-gated scroll the home page does.
  // Never in the preview iframe, where window.location is the editor's.
  useHashScroll(!isPreview && !!mainSection);

  const renderHalfContent = useCallback(
    (section: Section, cardColumns: number | undefined, resolvedPage: Page) =>
      renderSectionContent(section, resolvedPage, colors, styleSettings, isPreview, cardColumns, onBlogNavigate),
    [colors, styleSettings, isPreview, onBlogNavigate],
  );

  if (!page || !builtConfig) return null;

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
  const nodeContent = mainSection.type === "metadata" ? mainSection.content : undefined;
  const hideNav = nodeContent?.hide_nav === true;
  const hideFooter = nodeContent?.hide_footer === true;
  // App mode: a page node shows its label as a visible title (+ optional subtitle)
  // unless turned off per page; it then IS the page's canonical <h1>.
  const app = builtConfig.app;
  // A sub-page can override the site-wide floating button with its own label / link /
  // style (and its own visibility). When opted in, `floatingOverride` holds the
  // page-node content so buildFloatingCtaProps sources these fields first; the gate
  // below then uses floating_cta_show instead of the site gate.
  const floatingOverride =
    nodeContent?.floating_cta_override === true ? nodeContent : undefined;
  // The override's icon switch is not translatable: the editor writes it on the page node
  // itself, in every language. Read it from the untranslated node, because a translation
  // copied from the default language holds its own copy of the whole content bag, and that
  // copy would keep an old value over a later change.
  const untranslatedNode = rawPage?.sections?.find((s) => s.id === mainSection.id);
  const overrideSocialIcon =
    untranslatedNode?.type === "metadata" ? untranslatedNode.content.floating_cta_social_icon : undefined;
  // Shared CTA display props — identical on the home page and every sub-page
  // (see src/lib/public/cta-props.ts); only the visibility gate differs, except when
  // a sub-page overrides the floating button (floatingOverride) with its own props.
  const bottomCtaProps = buildBottomCtaProps(page, colors, styleSettings);
  const floatingCtaProps = buildFloatingCtaProps(
    page, colors, styleSettings,
    floatingOverride
      ? {
          label: floatingOverride.floating_cta_label,
          type: floatingOverride.floating_cta_type,
          target: floatingOverride.floating_cta_target,
          style: floatingOverride.floating_cta_style,
          socialIcon: overrideSocialIcon,
        }
      : undefined,
  );
  // With an override the button links to the sub-page's own resolved target; the
  // onCTAClick fallback (inert button / preview interception) must match it.
  const onFloatingClick = floatingOverride
    ? () => { handleCTA(floatingCtaProps.ctaType, floatingCtaProps.ctaTarget); }
    : handleFloatingCTA;
  // Visibility: an override is self-governing (show unless explicitly turned off),
  // independent of the site show_floating_cta / floating_cta_all_pages gate. Without
  // an override, the sub-page inherits the site gate (unchanged behaviour).
  const showFloatingCta = floatingOverride
    ? floatingOverride.floating_cta_show !== false && Boolean(floatingCtaProps.label)
    : Boolean(page.show_floating_cta && page.floating_cta_all_pages && floatingCtaProps.label);
  const allSections = routeSections;
  // Existing Blog pages get the native listing until an editor adds a Blog section.
  // A deliberately hidden Blog section also suppresses the automatic listing.
  const hasBlogSection = mainSection.type === "blog" || sections.some((s) =>
    s.type === "blog" && s.navigation_mode === "hidden" &&
    s.hidden_location === "parent" && s.hidden_parent_id === mainSection.id,
  );
  // Editor-only: inserting in a sub-page gap must link the new section as a
  // child of this page's main section, otherwise it would land on the main page.
  const childOverrides: Partial<Section> = {
    navigation_mode: "hidden",
    hidden_location: "parent",
    hidden_parent_id: mainSection.id,
  };
  const elements = buildSectionBlocks(allSections, resolvedPage, {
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
    childOverrides,
    // Sub-pages have no built-in hero, so the first section would otherwise leave
    // an empty top band under the navbar. Collapse that top padding on every
    // sub-page, but keep `flushFirstToNav` false so a card-layout first section
    // keeps its card chrome (there is no hero for it to replace) — such a boxed
    // first block gets a compact top inset instead of `pt-0` (buildSectionBlocks).
    collapseFirstTop: true,
    flushFirstToNav: false,
  });

  return (
    <PageChrome
      page={page}
      colors={colors}
      styleSettings={styleSettings}
      allVisibleSections={allVisibleSections}
      currentLanguage={currentLanguage}
      isPreview={isPreview}
      onPreviewNavigate={onPreviewNavigate}
      previewNavValue={onPreviewNavigate ?? null}
      langSlots={langSlots}
      getBorderRadiusValue={getBorderRadiusValue}
      getShadowValue={getShadowValue}
      hideNav={hideNav}
      hideFooter={hideFooter}
      firstSectionFlush
      appScreen={app.enabled ? "subpage" : undefined}
      backSlug={parentPageSlug(sections, mainSection)}
      mainChildren={
        <>
          {/* Canonical (SEO) page <h1> for a metadata-anchored sub-page. A metadata node
              is structural-only, so this heading is visually hidden (sr-only) — unless the
              page shows its title (Pages → page → Page title; on by default in app mode),
              then it renders as the visible page title. It is a FALLBACK:
              skipped when a content section below already renders a visible <h1>
              (title heading level "h1"), so the page never ends up with two H1s — while a
              page with no visible H1 still keeps this one canonical heading. */}
          {anchorIsMetadata && !pageHasVisibleH1(allSections) && hasPlainText(mainSection.label) && (
            showsPageTitle(app, nodeContent) ? (
              <AppPageTitle
                title={mainSection.label}
                subtitle={typeof nodeContent?.page_subtitle === "string" ? nodeContent.page_subtitle : undefined}
                glow={app.titleGlow}
              />
            ) : (
              <SafeHtml
                as="h1"
                html={parseSimpleMarkdown(mainSection.label)}
                className="sr-only"
              />
            )
          )}

          {elements}
          {slug === "blog" && !hasBlogSection && (
            <BlogIndexContent
              posts={publishedBlogPostsNewestFirst(blogPosts ?? [])}
              effectiveColors={{ text: toCSS(colors.text), primary: toCSS(colors.primary),
                cardBackground: toCSS(colors.cardBg), secondaryText: toCSS(colors.secondaryText),
                border: toCSS(colors.border) }}
              formatDate={(date) => formatBlogDate(date, currentLanguage)}
              showHeading={false}
              isPreview={isPreview}
              onPostClick={onBlogNavigate}
            />
          )}
        </>
      }
      afterMain={
        page.show_bottom_cta !== false && page.bottom_cta_all_pages && bottomCtaProps.label && (
          <BottomCTA {...bottomCtaProps} onCTAClick={handleBottomCTA} />
        )
      }
      floatingCta={
        showFloatingCta && (
          <FloatingCTA {...floatingCtaProps} onCTAClick={onFloatingClick} />
        )
      }
    />
  );
}
