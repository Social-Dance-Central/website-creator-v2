/**
 * @file HeroCTAButtons.tsx
 * @description Renders hero CTA buttons (primary + optional secondary)
 * Extracted from HeroSection.tsx - Phase 6.1
 */

import { Button } from "@/components/ui/button";

/** Link structure for hero secondary CTA */
export interface HeroLink {
  label: string;
  target: string;
  type: string;
  showInHero?: boolean;
}

interface HeroCTAButtonsProps {
  mainCtaLabel?: string | null;
  handleCTA: () => void;
  getCtaAnimationClass: () => string;
  getAnimationSpeedClass: () => string;
  getButtonStyle: () => React.CSSProperties;
  heroLink?: HeroLink;
  handleSecondaryClick: (heroLink: HeroLink) => void;
  centered?: boolean;
}

export const HeroCTAButtons = ({
  mainCtaLabel,
  handleCTA,
  getCtaAnimationClass,
  getAnimationSpeedClass,
  getButtonStyle,
  heroLink,
  handleSecondaryClick,
  centered = true,
}: HeroCTAButtonsProps) => (
  <div className={`flex flex-wrap items-center ${centered ? "justify-center" : "justify-start"} gap-4`}>
    {mainCtaLabel && (
      <Button
        size="lg"
        onClick={() => handleCTA()}
        className={`text-lg px-6 sm:px-8 py-6 shadow-elegant max-w-full whitespace-normal text-center ${getCtaAnimationClass()} ${getAnimationSpeedClass()}`}
        style={{ 
          ...getButtonStyle(),
          animationDelay: "0.4s"
        }}
      >
        {mainCtaLabel}
      </Button>
    )}
    
    {heroLink && (
      <Button
        size="lg"
        variant="outline"
        onClick={() => handleSecondaryClick(heroLink)}
        className="text-lg px-6 sm:px-8 py-6 bg-white/10 backdrop-blur-sm text-white border-white/30 hover:bg-white/20 max-w-full whitespace-normal text-center"
        style={{ animationDelay: "0.5s" }}
      >
        {heroLink.label}
      </Button>
    )}
  </div>
);
