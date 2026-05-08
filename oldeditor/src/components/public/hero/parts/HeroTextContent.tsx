/**
 * @file HeroTextContent.tsx
 * @description Renders hero text content (title, tagline, info, CTAs) for split/right layouts
 * Extracted from HeroSection.tsx - Phase 6.1
 */

import { Button } from "@/components/ui/button";
import { HeroInfoLine } from "./HeroInfoLine";
import { HeroLink } from "./HeroCTAButtons";
import { Page } from "@/types/page";

interface HeroTextContentProps {
  page: Page;
  fontHeading: string;
  animationStyle: string;
  getAnimationSpeedClass: () => string;
  getCtaAnimationClass: () => string;
  getButtonStyle: () => React.CSSProperties;
  handleCTA: () => void;
  getSecondaryLink: () => HeroLink | undefined;
  handleSecondaryClick: (heroLink: HeroLink) => void;
  aligned?: "left" | "right";
  /** Whether to visually show title (content remains in DOM for SEO) */
  showTitle?: boolean;
  /** Whether to visually show tagline (content remains in DOM for SEO) */
  showTagline?: boolean;
  /** Whether to visually show location (content remains in DOM for SEO) */
  showLocation?: boolean;
  /** Whether to visually show dates (content remains in DOM for SEO) */
  showDates?: boolean;
}

export const HeroTextContent = ({
  page,
  fontHeading,
  animationStyle,
  getAnimationSpeedClass,
  getCtaAnimationClass,
  getButtonStyle,
  handleCTA,
  getSecondaryLink,
  handleSecondaryClick,
  aligned = "left",
  showTitle = true,
  showTagline = true,
  showLocation = true,
  showDates = true,
}: HeroTextContentProps) => {
  const heroLink = getSecondaryLink();
  
  return (
    <div className={aligned === "right" ? "text-right" : "text-left"}>
      {page.title && (
        <h1 
          className={`text-4xl md:text-5xl lg:text-6xl font-bold text-white mb-6 drop-shadow-lg ${animationStyle !== "none" ? "animate-fade-in-up" : ""} ${getAnimationSpeedClass()} ${showTitle ? "" : "sr-only"}`}
          style={{ fontFamily: `'${fontHeading}', system-ui, sans-serif` }}
        >
          {page.title}
        </h1>
      )}
      
      {page.tagline && (
        <p 
          className={`text-lg md:text-xl text-white/90 mb-8 ${aligned === "right" ? "ml-auto" : ""} max-w-lg drop-shadow-md ${animationStyle !== "none" ? "animate-fade-in-up" : ""} ${getAnimationSpeedClass()} ${showTagline ? "" : "sr-only"}`}
          style={{ animationDelay: "0.2s" }}
        >
          {page.tagline}
        </p>
      )}
      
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
      
      <div className={`flex flex-wrap items-center ${aligned === "right" ? "justify-end" : "justify-start"} gap-4`}>
        {page.main_cta_label && (
          <Button
            size="lg"
            onClick={() => handleCTA()}
            className={`text-lg px-8 py-6 shadow-elegant ${getCtaAnimationClass()} ${getAnimationSpeedClass()}`}
            style={{ 
              ...getButtonStyle(),
              animationDelay: "0.4s"
            }}
          >
            {page.main_cta_label}
          </Button>
        )}
        
        {heroLink && (
          <Button
            size="lg"
            variant="outline"
            onClick={() => handleSecondaryClick(heroLink)}
            className="text-lg px-8 py-6 bg-white/10 backdrop-blur-sm text-white border-white/30 hover:bg-white/20"
            style={{ animationDelay: "0.5s" }}
          >
            {heroLink.label}
          </Button>
        )}
      </div>
    </div>
  );
};
