/**
 * @file SectionPagePreview.tsx
 * @description Renders a single section as its own page (navigation_mode="page").
 * Full page layout: NavigationHeader → section content → FooterSection.
 */

import { useMemo, useCallback } from "react";
import { toCSS } from "@/lib/colors";
import { parseSimpleMarkdown } from "@/lib/public/simple-markdown";
import { SafeHtml } from "@/components/shared/SafeHtml";
import { useEffectiveColors } from "@/hooks/public/use-effective-colors";
import { useStyleSettings } from "@/hooks/public/use-style-settings";
import { usePublicStyles } from "@/hooks/public/use-public-styles";
import { usePublicLanguage } from "@/hooks/public/use-public-language";
import { SectionWrapper } from "./SectionWrapper";
import { SectionRenderer } from "./sections/SectionRenderer";
import { CardGridRow } from "./CardGridRow";
import { getCardGridColumns } from "@/lib/section-layout-matrix";
import { FooterSection } from "./FooterSection";
import { CookieConsent } from "./CookieConsent";
import { NavigationHeader } from "./navigation/NavigationHeader";
import { PreviewNavProvider } from "./PreviewNavContext";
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
  onPreviewNavigate?: (path: string | null) => void;
  onBlogNavigate?: (slug: string) => void;
  onSectionClick?: (sectionId: string) => void;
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
      pageId={page.id}
      pageTitle={page.title}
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
  onPreviewNavigate,
  onBlogNavigate,
  onSectionClick,
}: SectionPagePreviewProps) {
  // Resolve the page to the selected language (see PublicLanding for details).
  const { getTranslatedPage } = usePublicLanguage({
    page: rawPage,
    forcedLanguage: previewLanguage,
  });
  const page = useMemo(
    () => (rawPage ? getTranslatedPage() : null),
    [rawPage, getTranslatedPage],
  );

  const colors = useEffectiveColors(page ?? {});
  const styleSettings = useStyleSettings(page ?? {});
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

  const renderWrappedSection = useCallback(
    (section: Section, resolvedPage: Page) => (
      <SectionWrapper
        key={section.id}
        id={section.id}
        layout={section.layout}
        backgroundType={section.background_type ?? "default"}
        backgroundColor={section.background_color}
        gradientStart={section.gradient_start}
        gradientEnd={section.gradient_end}
        backgroundImage={section.background_image}
        backgroundVideo={section.background_video}
        overlayOpacity={section.overlay_opacity ?? 50}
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
        cardStyle={section.card_style}
        isPreview={isPreview}
        onClick={onSectionClick ? () => { onSectionClick(section.id); } : undefined}
        entranceClass={getSectionAnimationClass()}
        speedClass={getAnimationSpeedClass()}
      >
        <h2
          className={`text-xl sm:text-2xl md:text-3xl font-bold ${section.show_subtitle !== false && section.description ? "mb-2" : "mb-6"} ${getAlignmentClasses(section.title_alignment)} ${getSectionAnimationClass()} ${getAnimationSpeedClass()} ${section.show_title === false ? "sr-only" : ""}`}
          style={{
            animationDelay: "0s",
            fontFamily: `'${styleSettings.fontHeading}', system-ui, sans-serif`,
            color: toCSS(section.title_color || colors.heading),
          }}
        >
          {section.label}
        </h2>
        {section.description && (
          <SafeHtml
            html={parseSimpleMarkdown(section.description)}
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
      </SectionWrapper>
    ),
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
  const allSections = [mainSection, ...childSections];
  const elements: React.ReactNode[] = [];
  let i = 0;

  while (i < allSections.length) {
    const section = allSections[i];
    if (!section) {
      i++;
      continue;
    }
    const cols = getCardGridColumns(section.layout);
    if (cols) {
      const group: Section[] = [section];
      let j = i + 1;
      while (j < allSections.length && group.length < cols) {
        const next = allSections[j];
        if (!next || next.layout !== section.layout) break;
        group.push(next);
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
        />,
      );
      i = j;
    } else {
      elements.push(renderWrappedSection(section, resolvedPage));
      i++;
    }
  }

  return (
    <PreviewNavProvider value={onPreviewNavigate ?? null}>
    <div
      className="min-h-screen"
      style={{
        overflowX: "clip",
        backgroundColor: toCSS(colors.background),
        color: toCSS(colors.text),
        // Theme CSS variables — must mirror PublicLanding / SectionPage so
        // shadcn-var-driven elements (buttons, inputs, focus rings, accents) and
        // the card glow follow the page palette instead of the Energy-Blue
        // :root defaults. COMPLETE colors (toCSS): @theme maps --color-* to
        // var(--x) with no hsl() wrap, so bg-primary etc. need full colors.
        '--background': toCSS(colors.background),
        '--foreground': toCSS(colors.text),
        '--card': toCSS(colors.cardBg),
        '--card-foreground': toCSS(colors.text),
        '--heading-color': toCSS(colors.heading),
        '--text-color': toCSS(colors.text),
        '--border-color': toCSS(colors.border),
        '--card-text-color': toCSS(colors.cardText),
        '--surface-color': toCSS(colors.surface),
        '--nav-color': toCSS(colors.nav),
        '--nav-text-color': toCSS(colors.navText),
        '--primary': toCSS(colors.primary),
        '--primary-foreground': toCSS(colors.buttonText),
        '--muted': toCSS(colors.cardBg),
        '--muted-foreground': toCSS(colors.secondaryText),
        '--secondary': toCSS(colors.secondary),
        '--secondary-foreground': toCSS(colors.buttonText),
        '--accent': toCSS(colors.accent),
        '--accent-foreground': toCSS(colors.buttonText),
        '--border': toCSS(colors.border),
        '--input': toCSS(colors.border),
        '--ring': toCSS(colors.primary),
        '--glow-color': toCSS(colors.glow),
        '--primary-color': toCSS(colors.primary),
        '--link-color': toCSS(colors.link),
        '--font-heading': `'${styleSettings.fontHeading}'`,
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
        currentLanguage={previewLanguage}
        isPreview={isPreview}
        onPreviewNavigate={onPreviewNavigate}
      />

      {elements}

      <FooterSection
        page={page}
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

      {page.cookie_consent_enabled !== false && (
        <CookieConsent
          effectiveColorPrimary={toCSS(colors.primary)}
          effectiveColorFooterBg={toCSS(colors.footerBg)}
          effectiveColorBorder={toCSS(colors.border)}
          effectiveColorText={toCSS(colors.text)}
          effectiveColorSecondaryText={toCSS(colors.secondaryText)}
        />
      )}
    </div>
    </PreviewNavProvider>
  );
}
