import type React from "react";
import { toCSS } from "@/lib/colors";
import { internalPathSlug } from "@/lib/public/url-utils";
import { usePreviewNav } from "@/components/public/PreviewNavContext";
import { usePreviewDocument } from "@/components/public/PreviewDocumentContext";
import { usePublicStyles } from "@/hooks/public/use-public-styles";
import type { Page, Section, EffectiveColors, StyleSettings } from "@/types";
import { HeroBackground } from "./HeroBackground";
import { HeroInfoLine } from "./HeroInfoLine";
import { HeroCTAButtons, type HeroLink } from "./HeroCTAButtons";
import { HeroMediaCard } from "./HeroMediaCard";
import { HeroTextContent } from "./HeroTextContent";
import { HeroShadowDivider } from "./HeroShadowDivider";
import { HeroScrollIndicator } from "./HeroScrollIndicator";
import { CenteredLayout } from "./layouts/CenteredLayout";
import { SplitLayout } from "./layouts/SplitLayout";
import { LeftLayout } from "./layouts/LeftLayout";
import { RightLayout } from "./layouts/RightLayout";
import { StackedLayout } from "./layouts/StackedLayout";
import { MinimalLayout } from "./layouts/MinimalLayout";

interface HeroSectionProps {
  page: Page;
  effectiveColors: EffectiveColors;
  styleSettings: StyleSettings;
  onCTAClick?: () => void;
  languageSwitcher?: React.ReactNode;
  /** All sections — used to find secondary CTA from links section */
  sections?: Section[];
  /** Alias accepted from PublicLanding/SectionPagePreview callers. */
  sortedSections?: Section[];
  isPreview?: boolean;
}

function getHeightClass(heroHeight: string | undefined): string {
  switch (heroHeight) {
    case "large": return "min-h-[85vh]";
    case "medium": return "min-h-[70vh]";
    case "small": return "min-h-[50vh]";
    default: return "min-h-screen";
  }
}

function normalizeUrl(url: string): string {
  if (!url) return "#";
  if (url.startsWith("http://") || url.startsWith("https://") || url.startsWith("/")) return url;
  return `https://${url}`;
}

const NOOP_CTA = () => {
  /* no-op default for hero CTA */
};

export function HeroSection({
  page,
  effectiveColors,
  styleSettings,
  onCTAClick = NOOP_CTA,
  languageSwitcher,
  sections,
  sortedSections,

}: HeroSectionProps) {
  const previewNavigate = usePreviewNav();
  const previewDoc = usePreviewDocument();
  const resolvedSections = sections ?? sortedSections ?? [];
  const {
    getAnimationSpeedClass,
    getCtaAnimationClass,
    getGradientStyle,
    getButtonStyle,
  } = usePublicStyles(styleSettings, {
    accent: effectiveColors.accent,
    primary: effectiveColors.primary,
    gradientEnd: effectiveColors.gradientEnd,
    buttonText: effectiveColors.buttonText,
  });

  const heroLayout = page.hero_layout ?? "centered";
  const heroHeight = page.hero_height ?? "full";
  const showMediaCard = page.show_media_card ?? false;
  const showHeroLogo = page.show_hero_logo ?? false;
  const showTitle = page.show_hero_title ?? true;
  const showTagline = page.show_hero_tagline ?? true;
  const showLocation = page.show_hero_location ?? true;
  const showDates = page.show_hero_dates ?? true;

  const heightClass = getHeightClass(heroHeight);
  const animClass = styleSettings.animationStyle !== "none" ? "animate-fade-in-up" : "";
  const animSpeedClass = getAnimationSpeedClass();

  const effectiveHeroImage = effectiveColors.heroImage;

  // Determine if media is available
  const bgType = page.hero_background_type ?? "image";
  const hasMedia =
    (bgType === "video" && !!page.hero_video) ||
    (bgType === "image" && !!effectiveHeroImage);

  // Secondary CTA from links section
  function getSecondaryLink(): HeroLink | undefined {
    for (const s of resolvedSections) {
      if (s.type === "links") {
        const found = s.content.links?.find((l) => l.showInHero);
        if (found) return found as HeroLink;
      }
    }
    return undefined;
  }

  function handleSecondaryClick(heroLink: HeroLink) {
    if (heroLink.type === "url") {
      // In the editor preview, internal-page targets switch the preview pane.
      const slug = internalPathSlug(heroLink.target);
      if (previewNavigate && slug !== null) {
        previewNavigate(slug || null);
        return;
      }
      window.open(normalizeUrl(heroLink.target), "_blank");
    } else if (heroLink.type === "whatsapp") {
      window.open(`https://wa.me/${heroLink.target.replace(/[^0-9]/g, "")}`, "_blank");
    } else if (heroLink.type === "scroll") {
      const el = previewDoc.getElementById(`section-${heroLink.target}`);
      if (el) el.scrollIntoView({ behavior: "smooth" });
    }
  }

  // Pre-build shared nodes
  const backgroundNode = (
    <HeroBackground
      page={page}
      effectiveHeroImage={effectiveHeroImage}
      effectiveColorHeroOverlay={toCSS(effectiveColors.heroOverlay)}
      effectiveColorPrimary={effectiveColors.primary}
      effectiveColorGradientEnd={effectiveColors.gradientEnd}
      getGradientStyle={getGradientStyle}
    />
  );

  const heroLogoNode =
    showHeroLogo && page.logo ? (
      <div className={`mb-8 ${animClass} ${animSpeedClass}`}>
        <img
          src={page.logo}
          alt={page.logo_alt ?? page.title ?? "Logo"}
          className="h-24 md:h-32 w-auto mx-auto object-contain"
        />
      </div>
    ) : null;

  const mediaNode = (
    <HeroMediaCard
      page={page}
      effectiveHeroImage={effectiveHeroImage}
      effectiveColorAccent={effectiveColors.accent}
      animationStyle={styleSettings.animationStyle}
      getAnimationSpeedClass={getAnimationSpeedClass}
      hasMedia={hasMedia}
    />
  );

  const heroLink = getSecondaryLink();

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
    />
  );

  const ctaNodeCentered = (
    <HeroCTAButtons
      mainCtaLabel={page.main_cta_label}
      handleCTA={onCTAClick}
      getCtaAnimationClass={getCtaAnimationClass}
      getAnimationSpeedClass={getAnimationSpeedClass}
      getButtonStyle={getButtonStyle}
      heroLink={heroLink}
      handleSecondaryClick={handleSecondaryClick}
      centered={true}
    />
  );

  const ctaNode = (
    <HeroCTAButtons
      mainCtaLabel={page.main_cta_label}
      handleCTA={onCTAClick}
      getCtaAnimationClass={getCtaAnimationClass}
      getAnimationSpeedClass={getAnimationSpeedClass}
      getButtonStyle={getButtonStyle}
      heroLink={heroLink}
      handleSecondaryClick={handleSecondaryClick}
      centered={false}
    />
  );

  const headingColor = toCSS(effectiveColors.heading);

  const textContentNodeLeft = (
    <HeroTextContent
      page={page}
      fontHeading={styleSettings.fontHeading}
      headingColor={headingColor}
      animationStyle={styleSettings.animationStyle}
      getAnimationSpeedClass={getAnimationSpeedClass}
      getCtaAnimationClass={getCtaAnimationClass}
      getButtonStyle={getButtonStyle}
      handleCTA={onCTAClick}
      getSecondaryLink={getSecondaryLink}
      handleSecondaryClick={handleSecondaryClick}
      aligned="left"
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
      animationStyle={styleSettings.animationStyle}
      getAnimationSpeedClass={getAnimationSpeedClass}
      getCtaAnimationClass={getCtaAnimationClass}
      getButtonStyle={getButtonStyle}
      handleCTA={onCTAClick}
      getSecondaryLink={getSecondaryLink}
      handleSecondaryClick={handleSecondaryClick}
      aligned="right"
      showTitle={showTitle}
      showTagline={showTagline}
      showLocation={showLocation}
      showDates={showDates}
    />
  );

  const minimalBackgroundNode = (
    <div
      className="absolute inset-0"
      style={{
        background: getGradientStyle(
          toCSS(effectiveColors.background),
          toCSS(effectiveColors.primary),
        ),
      }}
    />
  );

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
  const scrollNode = (
    <HeroScrollIndicator
      targetSectionId={firstSection ? `section-${firstSection.id}` : undefined}
    />
  );

  switch (heroLayout) {
    case "centered":
      return (
        <CenteredLayout
          page={page}
          heightClass={heightClass}
          animationClass={animClass}
          animationSpeedClass={animSpeedClass}
          fontHeading={styleSettings.fontHeading}
          headingColor={headingColor}
          backgroundNode={backgroundNode}
          heroLogoNode={heroLogoNode}
          infoNodeCentered={infoNodeCentered}
          ctaNodeCentered={ctaNodeCentered}
          shadowNode={shadowNode}
          scrollNode={scrollNode}
          languageSwitcherNode={languageSwitcher}
          showTitle={showTitle}
          showTagline={showTagline}
        />
      );
    case "split":
      return (
        <SplitLayout
          heightClass={heightClass}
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
          showMediaCard={showMediaCard}
          hasMedia={hasMedia}
          animationClass={animClass}
          animationSpeedClass={animSpeedClass}
          fontHeading={styleSettings.fontHeading}
          headingColor={headingColor}
          effectiveHeroImage={effectiveHeroImage}
          backgroundNode={backgroundNode}
          heroLogoNode={heroLogoNode}
          infoNodeCentered={infoNodeCentered}
          ctaNodeCentered={ctaNodeCentered}
          shadowNode={shadowNode}
          scrollNode={scrollNode}
          showTitle={showTitle}
          showTagline={showTagline}
        />
      );
    case "left":
      return (
        <LeftLayout
          page={page}
          heightClass={heightClass}
          animationClass={animClass}
          animationSpeedClass={animSpeedClass}
          fontHeading={styleSettings.fontHeading}
          headingColor={headingColor}
          backgroundNode={backgroundNode}
          heroLogoNode={heroLogoNode}
          infoNode={infoNode}
          ctaNode={ctaNode}
          shadowNode={shadowNode}
          scrollNode={scrollNode}
          showTitle={showTitle}
          showTagline={showTagline}
        />
      );
    case "minimal":
      return (
        <MinimalLayout
          page={page}
          heightClass={heightClass}
          animationClass={animClass}
          animationSpeedClass={animSpeedClass}
          fontHeading={styleSettings.fontHeading}
          headingColor={headingColor}
          minimalBackgroundNode={minimalBackgroundNode}
          heroLogoNode={heroLogoNode}
          ctaNodeCentered={ctaNodeCentered}
          shadowNode={shadowNode}
          scrollNode={scrollNode}
          showTitle={showTitle}
          showTagline={showTagline}
        />
      );
    default:
      return null;
  }
}
