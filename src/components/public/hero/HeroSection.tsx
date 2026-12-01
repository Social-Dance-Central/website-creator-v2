import type React from "react";
import { toCSS } from "@/lib/colors";
import { toPlainText } from "@/lib/public/rich-text";
import { heroHasContentBelowLogo, heroLogoOf } from "@/lib/public/hero-visibility";
import { cdnImage, handleImgVariantError, imgVariantRecoveryRef } from "@/lib/public/image-cdn";
import { SafeHtml } from "@/components/shared/SafeHtml";
import { parseSimpleMarkdown } from "@/lib/public/simple-markdown";
import { ctaResolutionSections, useCtaAnchorProps } from "@/lib/public/cta-link";
import { usePublicStyles } from "@/hooks/public/use-public-styles";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { t } from "@/lib/public/ui-strings";
import type { Page, Section, EffectiveColors, StyleSettings } from "@/types";
import { HeroBackground } from "./HeroBackground";
import { HeroInfoLine } from "./HeroInfoLine";
import { HeroCTAButtons } from "./HeroCTAButtons";
import { HeroMediaCard } from "./HeroMediaCard";
import { HeroTextContent } from "./HeroTextContent";
import { HeroShadowDivider } from "./HeroShadowDivider";
import { HeroScrollIndicator } from "./HeroScrollIndicator";
import { HeroCarousel, usableHeroSlides } from "./HeroCarousel";
import type { HeroScrollIcon } from "./hero-scroll-icons";
import { CenteredLayout } from "./layouts/CenteredLayout";
import { SplitLayout } from "./layouts/SplitLayout";
import { LeftLayout } from "./layouts/LeftLayout";
import { RightLayout } from "./layouts/RightLayout";
import { StackedLayout } from "./layouts/StackedLayout";
import { MinimalLayout } from "./layouts/MinimalLayout";

/** Heading tag for the hero title. Defaults to h1 for the page-level hero; the
 *  in-page "hero" section passes h2/h3/p so a page keeps a single canonical h1. */
export type HeroTitleTag = "h1" | "h2" | "h3" | "p";

interface HeroSectionProps {
  page: Page;
  effectiveColors: EffectiveColors;
  styleSettings: StyleSettings;
  languageSwitcher?: React.ReactNode;
  /** All sections — used to find secondary CTA from links section */
  sections?: Section[];
  /** Alias accepted from PublicLanding/SectionPagePreview callers. */
  sortedSections?: Section[];
  isPreview?: boolean;
  /** Tag rendered for the hero title. Defaults to "h1" (page hero). */
  titleAs?: HeroTitleTag;
  /** Show the scroll-to-next-section chevron. Defaults to true (page hero). */
  showScrollIndicator?: boolean;
  /** Which scroll-indicator icon to render. Defaults to a single chevron. */
  scrollIcon?: HeroScrollIcon;
  /** Render the hero's own background layer. Defaults to true (page hero). When
   *  false, the hero is transparent so the surrounding container's background
   *  shows through (used by the in-page "hero" section). */
  showBackground?: boolean;
  /** Overrides the `hero_height`-derived min-height class (e.g. "min-h-0" for the
   *  app-mode overlay home, where the surrounding screen owns the height). */
  heightClassName?: string;
  /** Overrides the hero's top padding (default "pt-16"; the app-mode overlay
   *  home passes a tighter one so the screen fits a phone). */
  topPaddingClassName?: string;
}

function getHeightClass(heroHeight: string | undefined): string {
  switch (heroHeight) {
    case "large": return "min-h-[85vh]";
    case "medium": return "min-h-[70vh]";
    case "small": return "min-h-[50vh]";
    default: return "min-h-screen";
  }
}

export function HeroSection({
  page,
  effectiveColors,
  styleSettings,
  languageSwitcher,
  sections,
  sortedSections,
  titleAs = "h1",
  showScrollIndicator = true,
  scrollIcon = "chevron",
  showBackground = true,
  heightClassName,
  topPaddingClassName = "pt-16",
}: HeroSectionProps) {
  const lang = usePublicLanguageCode();
  const resolvedSections = sections ?? sortedSections ?? [];
  const {
    getAnimationSpeedClass,
    getCtaAnimationClass,
    getGradientStyle,
    getButtonStyle,
  } = usePublicStyles(styleSettings, {
    accent: effectiveColors.accent,
    primary: effectiveColors.primary,
    gradientStart: effectiveColors.gradientStart,
    gradientEnd: effectiveColors.gradientEnd,
    buttonText: effectiveColors.buttonText,
    buttonGradientStart: page.button_gradient_start,
    buttonGradientEnd: page.button_gradient_end,
  });

  // Hero CTA buttons: up to 4 (main + secondary + cta3 + cta4), each optional.
  // The show_hero_buttons toggle hides them all at once (defaults to shown).
  const showHeroButtons = page.show_hero_buttons ?? true;
  // CTAs render as real anchors so they navigate on the published site; the
  // editor preview intercepts the click (scroll iframe / switch pane).
  // Resolve against the FULL section list (incl. page nodes) — the same source
  // the bottom/floating CTAs use — NOT the render-filtered `resolvedSections`,
  // which drops page nodes and would turn a "go to page" target into a dead link.
  const ctaSections = ctaResolutionSections(page);
  // Hooks run unconditionally (rules of hooks); labels are gated below.
  const mainCtaAnchor = useCtaAnchorProps(page.main_cta_type, page.main_cta_target, ctaSections);
  const secondaryAnchor = useCtaAnchorProps(page.secondary_cta_type, page.secondary_cta_target, ctaSections);
  const cta3Anchor = useCtaAnchorProps(page.cta3_type, page.cta3_target, ctaSections);
  const cta4Anchor = useCtaAnchorProps(page.cta4_type, page.cta4_target, ctaSections);
  const heroButtons = showHeroButtons
    ? [
        { label: page.main_cta_label, anchor: mainCtaAnchor, style: page.main_cta_style },
        { label: page.secondary_cta_label, anchor: secondaryAnchor, style: page.secondary_cta_style },
        { label: page.cta3_label, anchor: cta3Anchor, style: page.cta3_style },
        { label: page.cta4_label, anchor: cta4Anchor, style: page.cta4_style },
      ]
    : [];

  const heroLayout = page.hero_layout ?? "centered";
  const heroHeight = page.hero_height ?? "full";
  const showMediaCard = page.show_media_card ?? false;
  const showHeroLogo = page.show_hero_logo ?? false;
  const heroLogo = heroLogoOf(page);
  const showTitle = page.show_hero_title ?? true;
  const showTagline = page.show_hero_tagline ?? true;
  const showLocation = page.show_hero_location ?? true;
  const showDates = page.show_hero_dates ?? true;

  const heightClass = heightClassName ?? getHeightClass(heroHeight);
  const animClass = styleSettings.animationStyle !== "none" ? "animate-fade-in-up" : "";
  const animSpeedClass = getAnimationSpeedClass();

  const effectiveHeroImage = effectiveColors.heroImage;
  // Optional mobile hero image — swaps in below 768px, falls back to the desktop image.
  const effectiveHeroImageMobile = effectiveColors.heroImageMobile;

  // Per-hero text color overrides (fall back to the global heading / default white).
  const headingColor = page.hero_title_color
    ? toCSS(page.hero_title_color)
    : toCSS(effectiveColors.heading);
  const taglineColor = page.hero_tagline_color ? toCSS(page.hero_tagline_color) : undefined;
  const infoColor = page.hero_info_color ? toCSS(page.hero_info_color) : undefined;

  // Determine if media is available
  const bgType = page.hero_background_type ?? "image";
  const hasMedia =
    (bgType === "video" && !!page.hero_video) ||
    (bgType === "image" && !!effectiveHeroImage);

  // Pre-build shared nodes. When showBackground is false the hero renders no
  // background layer, so the surrounding container's background shows through.
  const backgroundNode = showBackground ? (
    <HeroBackground
      page={page}
      effectiveHeroImage={effectiveHeroImage}
      effectiveHeroImageMobile={effectiveHeroImageMobile}
      effectiveColorHeroOverlay={toCSS(effectiveColors.heroOverlay)}
      effectiveColorPrimary={effectiveColors.primary}
      effectiveColorGradientEnd={effectiveColors.gradientEnd}
      getGradientStyle={getGradientStyle}
    />
  ) : null;

  const heroLogoNode =
    showHeroLogo && heroLogo ? (
      <div className={`${heroHasContentBelowLogo(page) ? "mb-8" : ""} ${animClass} ${animSpeedClass}`}>
        <img
          src={cdnImage(heroLogo, { width: 800, profile: "nearLossless" })}
          alt={page.logo_alt ?? (toPlainText(page.title) || t("chromeLogo", lang))}
          decoding="async"
          onError={handleImgVariantError(heroLogo)}
          ref={imgVariantRecoveryRef(heroLogo)}
          className="h-24 md:h-32 w-auto mx-auto object-contain"
        />
      </div>
    ) : null;

  const mediaNode = (
    <HeroMediaCard
      page={page}
      effectiveHeroImage={effectiveHeroImage}
      effectiveHeroImageMobile={effectiveHeroImageMobile}
      effectiveColorAccent={effectiveColors.accent}
      animationStyle={styleSettings.animationStyle}
      getAnimationSpeedClass={getAnimationSpeedClass}
      hasMedia={hasMedia}
    />
  );

  const infoNodeCentered = (
    <HeroInfoLine
      locationText={page.location_text}
      startDate={page.start_date}
      endDate={page.end_date}
      centered={true}
      animationStyle={styleSettings.animationStyle}
      getAnimationSpeedClass={getAnimationSpeedClass}
      showLocation={showLocation}
      showDates={showDates}
      infoColor={infoColor}
    />
  );

  const infoNode = (
    <HeroInfoLine
      locationText={page.location_text}
      startDate={page.start_date}
      endDate={page.end_date}
      centered={false}
      animationStyle={styleSettings.animationStyle}
      getAnimationSpeedClass={getAnimationSpeedClass}
      showLocation={showLocation}
      showDates={showDates}
      infoColor={infoColor}
    />
  );

  const ctaNodeCentered = (
    <HeroCTAButtons
      buttons={heroButtons}
      getCtaAnimationClass={getCtaAnimationClass}
      getAnimationSpeedClass={getAnimationSpeedClass}
      getButtonStyle={getButtonStyle}
      centered={true}
    />
  );

  const ctaNode = (
    <HeroCTAButtons
      buttons={heroButtons}
      getCtaAnimationClass={getCtaAnimationClass}
      getAnimationSpeedClass={getAnimationSpeedClass}
      getButtonStyle={getButtonStyle}
      centered={false}
    />
  );

  const textContentNodeLeft = (
    <HeroTextContent
      page={page}
      fontHeading={styleSettings.fontHeading}
      headingColor={headingColor}
      taglineColor={taglineColor}
      infoColor={infoColor}
      animationStyle={styleSettings.animationStyle}
      getAnimationSpeedClass={getAnimationSpeedClass}
      getCtaAnimationClass={getCtaAnimationClass}
      getButtonStyle={getButtonStyle}
      buttons={heroButtons}
      aligned="left"
      titleAs={titleAs}
      showTitle={showTitle}
      showTagline={showTagline}
      showLocation={showLocation}
      showDates={showDates}
    />
  );

  const textContentNodeRight = (
    <HeroTextContent
      page={page}
      fontHeading={styleSettings.fontHeading}
      headingColor={headingColor}
      taglineColor={taglineColor}
      infoColor={infoColor}
      animationStyle={styleSettings.animationStyle}
      getAnimationSpeedClass={getAnimationSpeedClass}
      getCtaAnimationClass={getCtaAnimationClass}
      getButtonStyle={getButtonStyle}
      buttons={heroButtons}
      aligned="right"
      titleAs={titleAs}
      showTitle={showTitle}
      showTagline={showTagline}
      showLocation={showLocation}
      showDates={showDates}
    />
  );

  const minimalBackgroundNode = showBackground ? (
    <div
      className="absolute inset-0"
      style={{
        background: getGradientStyle(
          toCSS(effectiveColors.background),
          toCSS(effectiveColors.primary),
        ),
      }}
    />
  ) : null;

  // Hero bottom shadow divider + scroll-to-next-section indicator
  const shadowNode = (
    <HeroShadowDivider
      effectiveColorBackground={toCSS(effectiveColors.background)}
      enabled={page.hero_shadow_enabled ?? true}
      intensity={
        (page.hero_shadow_intensity as "subtle" | "normal" | "strong" | undefined) ?? "normal"
      }
    />
  );

  const firstSection = resolvedSections[0];
  const scrollNode = showScrollIndicator ? (
    <HeroScrollIndicator
      targetSectionId={firstSection ? `section-${firstSection.id}` : undefined}
      icon={scrollIcon}
    />
  ) : null;

  // Poster carousel: the posters carry their own title/dates/venue, so they are shown
  // whole and replace the layout. The title stays as screen-reader text (the page's
  // canonical heading) and the hero buttons sit below the posters.
  const carouselSlides = bgType === "carousel" ? usableHeroSlides(page.hero_slides) : [];
  const carouselNode = carouselSlides.length > 0 ? (
    // No top padding: the navbar is in the page flow (sticky), and the padding the other
    // layouts keep is hidden behind their full-bleed background — here it would be a gap.
    <section className="relative pb-10 overflow-hidden" data-testid="hero-carousel">
      {page.title && (
        <SafeHtml as={titleAs} html={parseSimpleMarkdown(page.title)} className="sr-only" />
      )}
      <HeroCarousel
        slides={carouselSlides}
        fallbackAlt={toPlainText(page.title) || t("chromeHeroImage", lang)}
      />
      {heroButtons.some((b) => b.label) && (
        <div className="relative z-10 container mx-auto px-6 mt-6">{ctaNodeCentered}</div>
      )}
    </section>
  ) : null;

  const layoutNode = carouselNode ?? ((): React.ReactNode => {
  switch (heroLayout) {
    case "centered":
      return (
        <CenteredLayout
          page={page}
          heightClass={heightClass}
          topPadClass={topPaddingClassName}
          animationClass={animClass}
          animationSpeedClass={animSpeedClass}
          fontHeading={styleSettings.fontHeading}
          headingColor={headingColor}
          taglineColor={taglineColor}
          backgroundNode={backgroundNode}
          heroLogoNode={heroLogoNode}
          infoNodeCentered={infoNodeCentered}
          ctaNodeCentered={ctaNodeCentered}
          shadowNode={shadowNode}
          scrollNode={scrollNode}
          titleAs={titleAs}
          showTitle={showTitle}
          showTagline={showTagline}
        />
      );
    case "split":
      return (
        <SplitLayout
          heightClass={heightClass}
          topPadClass={topPaddingClassName}
          showMediaCard={showMediaCard}
          hasMedia={hasMedia}
          backgroundNode={backgroundNode}
          heroLogoNode={heroLogoNode}
          textContentNodeLeft={textContentNodeLeft}
          mediaNode={mediaNode}
          shadowNode={shadowNode}
          scrollNode={scrollNode}
        />
      );
    case "right":
      return (
        <RightLayout
          heightClass={heightClass}
          topPadClass={topPaddingClassName}
          showMediaCard={showMediaCard}
          hasMedia={hasMedia}
          backgroundNode={backgroundNode}
          heroLogoNode={heroLogoNode}
          textContentNodeRight={textContentNodeRight}
          mediaNode={mediaNode}
          shadowNode={shadowNode}
          scrollNode={scrollNode}
        />
      );
    case "stacked":
      return (
        <StackedLayout
          page={page}
          heightClass={heightClass}
          topPadClass={topPaddingClassName}
          showMediaCard={showMediaCard}
          hasMedia={hasMedia}
          animationClass={animClass}
          animationSpeedClass={animSpeedClass}
          fontHeading={styleSettings.fontHeading}
          headingColor={headingColor}
          taglineColor={taglineColor}
          effectiveHeroImage={effectiveHeroImage}
          effectiveHeroImageMobile={effectiveHeroImageMobile}
          backgroundNode={backgroundNode}
          heroLogoNode={heroLogoNode}
          infoNodeCentered={infoNodeCentered}
          ctaNodeCentered={ctaNodeCentered}
          shadowNode={shadowNode}
          scrollNode={scrollNode}
          titleAs={titleAs}
          showTitle={showTitle}
          showTagline={showTagline}
        />
      );
    case "left":
      return (
        <LeftLayout
          page={page}
          heightClass={heightClass}
          topPadClass={topPaddingClassName}
          animationClass={animClass}
          animationSpeedClass={animSpeedClass}
          fontHeading={styleSettings.fontHeading}
          headingColor={headingColor}
          taglineColor={taglineColor}
          backgroundNode={backgroundNode}
          heroLogoNode={heroLogoNode}
          infoNode={infoNode}
          ctaNode={ctaNode}
          shadowNode={shadowNode}
          scrollNode={scrollNode}
          titleAs={titleAs}
          showTitle={showTitle}
          showTagline={showTagline}
        />
      );
    case "minimal":
      return (
        <MinimalLayout
          page={page}
          heightClass={heightClass}
          topPadClass={topPaddingClassName}
          animationClass={animClass}
          animationSpeedClass={animSpeedClass}
          fontHeading={styleSettings.fontHeading}
          headingColor={headingColor}
          taglineColor={taglineColor}
          minimalBackgroundNode={minimalBackgroundNode}
          heroLogoNode={heroLogoNode}
          ctaNodeCentered={ctaNodeCentered}
          shadowNode={shadowNode}
          scrollNode={scrollNode}
          titleAs={titleAs}
          showTitle={showTitle}
          showTagline={showTagline}
        />
      );
    default:
      return null;
  }
  })();

  // Language picker in the "hero" position — rendered below the hero content, layout-agnostic
  // (previously only wired into the centered layout, so it silently vanished on other layouts).
  return (
    <>
      {layoutNode}
      {languageSwitcher ? (
        <div className="flex justify-center py-4">{languageSwitcher}</div>
      ) : null}
    </>
  );
}
