import { toCSS } from "@/lib/public/colorUtils";
import { Section, Page } from "@/types/page";
import { CenteredLayout } from "./hero/layouts/CenteredLayout";
import { SplitLayout } from "./hero/layouts/SplitLayout";
import { RightLayout } from "./hero/layouts/RightLayout";
import { StackedLayout } from "./hero/layouts/StackedLayout";
import { LeftLayout } from "./hero/layouts/LeftLayout";
import { MinimalLayout } from "./hero/layouts/MinimalLayout";
import {
  HeroBackground,
  HeroInfoLine,
  HeroCTAButtons,
  HeroShadowDivider,
  HeroScrollIndicator,
  HeroMediaCard,
  HeroTextContent,
  type HeroLink,
} from "./hero/parts";

interface HeroSectionProps {
  page: Page;
  effectiveHeroImage: string;
  effectiveColorHeroOverlay: string;
  effectiveColorPrimary: string;
  effectiveColorGradientEnd: string;
  effectiveColorBackground: string;
  effectiveColorAccent: string;
  effectiveColorButtonText: string;
  fontHeading: string;
  animationStyle: string;
  sortedSections: Section[];
  getAnimationSpeedClass: () => string;
  getCtaAnimationClass: () => string;
  getGradientStyle: (start: string, end: string) => string;
  getButtonStyle: () => React.CSSProperties;
  handleCTA: (type?: string, target?: string) => void;
  /** Optional language switcher element to render below CTAs */
  languageSwitcher?: React.ReactNode;
}

export const HeroSection = ({
  page,
  effectiveHeroImage,
  effectiveColorHeroOverlay,
  effectiveColorPrimary,
  effectiveColorGradientEnd,
  effectiveColorBackground,
  effectiveColorAccent,
  effectiveColorButtonText: _effectiveColorButtonText,
  fontHeading,
  animationStyle,
  sortedSections,
  getAnimationSpeedClass,
  getCtaAnimationClass,
  getGradientStyle,
  getButtonStyle,
  handleCTA,
  languageSwitcher,
}: HeroSectionProps) => {
  const heroLayout = page.hero_layout || "centered";
  const heroHeight = page.hero_height || "full";
  const showMediaCard = page.show_media_card ?? false;
  const showHeroLogo = page.show_hero_logo ?? false;
  
  // SEO-safe visibility toggles (default true for backward compatibility)
  const showTitle = page.show_hero_title ?? true;
  const showTagline = page.show_hero_tagline ?? true;
  const showLocation = page.show_hero_location ?? true;
  const showDates = page.show_hero_dates ?? true;

  // Height class mapping
  const getHeightClass = () => {
    switch (heroHeight) {
      case "full": return "min-h-screen";
      case "large": return "min-h-[85vh]";
      case "medium": return "min-h-[70vh]";
      case "small": return "min-h-[50vh]";
      default: return "min-h-screen";
    }
  };

  // Get secondary CTA link if available
  const getSecondaryLink = (): HeroLink | undefined => {
    return sortedSections
      .find((s) => s.type === "links")
      ?.content?.links?.find((l): l is HeroLink => Boolean(l.showInHero));
  };

  // Normalize URL - add protocol if missing
  const normalizeUrl = (url: string): string => {
    if (!url) return "#";
    if (url.startsWith("http://") || url.startsWith("https://") || url.startsWith("/")) {
      return url;
    }
    return `https://${url}`;
  };

  const handleSecondaryClick = (heroLink: HeroLink) => {
    if (heroLink.type === "url") {
      window.open(normalizeUrl(heroLink.target), "_blank");
    } else if (heroLink.type === "whatsapp") {
      window.open(`https://wa.me/${heroLink.target.replace(/[^0-9]/g, "")}`, "_blank");
    } else if (heroLink.type === "scroll") {
      const element = document.getElementById(`section-${heroLink.target}`);
      if (element) element.scrollIntoView({ behavior: "smooth" });
    }
  };

  // Check if we have media (image or video)
  const hasMedia = (page.hero_background_type === "video" && page.hero_video) || 
                   ((page.hero_background_type || "image") === "image" && effectiveHeroImage);

  // Pre-compute all nodes using extracted parts
  const heightClass = getHeightClass();
  const animationClass = animationStyle !== "none" ? "animate-fade-in-up" : "";
  const animationSpeedClass = getAnimationSpeedClass();
  const heroLink = getSecondaryLink();

  const backgroundNode = (
    <HeroBackground
      page={page}
      effectiveHeroImage={effectiveHeroImage}
      effectiveColorHeroOverlay={effectiveColorHeroOverlay}
      effectiveColorPrimary={effectiveColorPrimary}
      effectiveColorGradientEnd={effectiveColorGradientEnd}
      getGradientStyle={getGradientStyle}
    />
  );

  const shadowNode = (
    <HeroShadowDivider 
      effectiveColorBackground={effectiveColorBackground}
      enabled={page.hero_shadow_enabled ?? true}
      intensity={page.hero_shadow_intensity ?? "normal"}
    />
  );
  const scrollNode = <HeroScrollIndicator sortedSections={sortedSections} />;

  // Hero logo node (conditionally rendered based on show_hero_logo)
  const heroLogoNode = showHeroLogo && page.logo ? (
    <div className={`mb-8 ${animationClass} ${animationSpeedClass}`}>
      <img 
        src={page.logo} 
        alt={page.logo_alt || page.title || "Logo"}
        className="h-24 md:h-32 w-auto mx-auto object-contain"
      />
    </div>
  ) : null;

  const mediaNode = (
    <HeroMediaCard
      page={page}
      effectiveHeroImage={effectiveHeroImage}
      effectiveColorAccent={effectiveColorAccent}
      animationStyle={animationStyle}
      getAnimationSpeedClass={getAnimationSpeedClass}
      hasMedia={!!hasMedia}
    />
  );

  const infoNodeCentered = (
    <HeroInfoLine
      locationText={page.location_text}
      startDate={page.start_date}
      endDate={page.end_date}
      centered={true}
      animationStyle={animationStyle}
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
      animationStyle={animationStyle}
      getAnimationSpeedClass={getAnimationSpeedClass}
      showLocation={showLocation}
      showDates={showDates}
    />
  );

  const ctaNodeCentered = (
    <HeroCTAButtons
      mainCtaLabel={page.main_cta_label}
      handleCTA={() => handleCTA()}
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
      handleCTA={() => handleCTA()}
      getCtaAnimationClass={getCtaAnimationClass}
      getAnimationSpeedClass={getAnimationSpeedClass}
      getButtonStyle={getButtonStyle}
      heroLink={heroLink}
      handleSecondaryClick={handleSecondaryClick}
      centered={false}
    />
  );

  const textContentNodeLeft = (
    <HeroTextContent
      page={page}
      fontHeading={fontHeading}
      animationStyle={animationStyle}
      getAnimationSpeedClass={getAnimationSpeedClass}
      getCtaAnimationClass={getCtaAnimationClass}
      getButtonStyle={getButtonStyle}
      handleCTA={() => handleCTA()}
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
      fontHeading={fontHeading}
      animationStyle={animationStyle}
      getAnimationSpeedClass={getAnimationSpeedClass}
      getCtaAnimationClass={getCtaAnimationClass}
      getButtonStyle={getButtonStyle}
      handleCTA={() => handleCTA()}
      getSecondaryLink={getSecondaryLink}
      handleSecondaryClick={handleSecondaryClick}
      aligned="right"
      showTitle={showTitle}
      showTagline={showTagline}
      showLocation={showLocation}
      showDates={showDates}
    />
  );

  // Special minimal background (gradient only) - exact copy of original minimal block
  const minimalBackgroundNode = (
    <div 
      className="absolute inset-0"
      style={{
        background: getGradientStyle(toCSS(effectiveColorBackground), toCSS(effectiveColorPrimary)),
      }}
    />
  );

  // Layout switcher
  switch (heroLayout) {
    case "centered":
      return (
        <CenteredLayout
          page={page}
          heightClass={heightClass}
          animationClass={animationClass}
          animationSpeedClass={animationSpeedClass}
          fontHeading={fontHeading}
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
          hasMedia={!!hasMedia}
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
          hasMedia={!!hasMedia}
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
          hasMedia={!!hasMedia}
          animationClass={animationClass}
          animationSpeedClass={animationSpeedClass}
          fontHeading={fontHeading}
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
          animationClass={animationClass}
          animationSpeedClass={animationSpeedClass}
          fontHeading={fontHeading}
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
          animationClass={animationClass}
          animationSpeedClass={animationSpeedClass}
          fontHeading={fontHeading}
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
};
