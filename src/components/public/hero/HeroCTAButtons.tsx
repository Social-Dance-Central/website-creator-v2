import type React from "react";
import { Button } from "@/components/ui/button";
import { RichButtonLabel } from "@/components/shared/RichButtonLabel";
import type { CtaAnchorProps } from "@/lib/public/cta-link";

interface HeroCTAButtonsProps {
  mainCtaLabel?: string | null;
  /** Anchor props for the main CTA (null when there is no usable target). */
  mainAnchor?: CtaAnchorProps | null;
  getCtaAnimationClass: () => string;
  getAnimationSpeedClass: () => string;
  getButtonStyle: () => React.CSSProperties;
  /** Label for the optional secondary CTA (omit/empty to hide it). */
  secondaryCtaLabel?: string | null;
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
  secondaryCtaLabel,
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
          <RichButtonLabel label={mainCtaLabel} />
        </Button>
      )}

      {secondaryCtaLabel && (
        <Button
          size="lg"
          render={secondaryAnchor ? <a {...secondaryAnchor} /> : undefined}
          className={`text-lg px-6 sm:px-8 py-6 shadow-elegant max-w-full whitespace-normal text-center ${getCtaAnimationClass()} ${getAnimationSpeedClass()}`}
          style={{ ...getButtonStyle(), animationDelay: "0.5s" }}
        >
          <RichButtonLabel label={secondaryCtaLabel} />
        </Button>
      )}
    </div>
  );
}
