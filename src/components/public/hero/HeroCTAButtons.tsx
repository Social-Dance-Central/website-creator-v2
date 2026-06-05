import type React from "react";
import { Button } from "@/components/ui/button";
import type { CtaAnchorProps } from "@/lib/public/cta-link";

/** Link structure for hero secondary CTA */
export interface HeroLink {
  label: string;
  target: string;
  type: string;
  showInHero?: boolean;
}

interface HeroCTAButtonsProps {
  mainCtaLabel?: string | null;
  /** Anchor props for the main CTA (null when there is no usable target). */
  mainAnchor?: CtaAnchorProps | null;
  getCtaAnimationClass: () => string;
  getAnimationSpeedClass: () => string;
  getButtonStyle: () => React.CSSProperties;
  heroLink?: HeroLink;
  /** Anchor props for the secondary CTA. */
  secondaryAnchor?: CtaAnchorProps | null;
  centered?: boolean;
}

export function HeroCTAButtons({
  mainCtaLabel,
  mainAnchor,
  getCtaAnimationClass,
  getAnimationSpeedClass,
  getButtonStyle,
  heroLink,
  secondaryAnchor,
  centered = true,
}: HeroCTAButtonsProps) {
  return (
    <div
      className={`flex flex-wrap items-center ${centered ? "justify-center" : "justify-start"} gap-4`}
    >
      {mainCtaLabel && (
        <Button
          size="lg"
          render={mainAnchor ? <a {...mainAnchor} /> : undefined}
          className={`text-lg px-6 sm:px-8 py-6 shadow-elegant max-w-full whitespace-normal text-center ${getCtaAnimationClass()} ${getAnimationSpeedClass()}`}
          style={{ ...getButtonStyle(), animationDelay: "0.4s" }}
        >
          {mainCtaLabel}
        </Button>
      )}

      {heroLink && (
        <Button
          size="lg"
          variant="outline"
          render={secondaryAnchor ? <a {...secondaryAnchor} /> : undefined}
          className="text-lg px-6 sm:px-8 py-6 bg-white/10 backdrop-blur-sm text-white border-white/30 hover:bg-white/20 max-w-full whitespace-normal text-center"
          style={{ animationDelay: "0.5s" }}
        >
          {heroLink.label}
        </Button>
      )}
    </div>
  );
}
