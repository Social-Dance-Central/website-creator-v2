/**
 * @file FloatingCTA.tsx
 * @description Fixed floating call-to-action button at the bottom-right corner.
 */

import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RichButtonLabel } from "@/components/shared/RichButtonLabel";
import { useCtaAnchorProps } from "@/lib/public/cta-link";
import type { Section } from "@/types";

interface FloatingCTAProps {
  label: string;
  ctaType?: string;
  ctaTarget?: string;
  /** All sections — resolves "scroll to a page-mode section" targets. */
  sections?: Section[];
  /** Resolved primary color string */
  primaryColor: string;
  /** Resolved button text color */
  buttonTextColor?: string;
  animationType?: string;
  buttonStyle?: string;
  /** Gradient start color for the button (used when buttonStyle === "gradient"). */
  gradientStart?: string;
  gradientEnd?: string;
  onCTAClick?: () => void;
}

function getAnimationClass(animationType?: string): string {
  switch (animationType) {
    case "none":      return "";
    case "pulse":     return "animate-pulse";
    case "bounce":    return "animate-bounce";
    case "shake":     return "animate-shake";
    case "heartbeat": return "animate-heartbeat";
    case "pulse-glow":
    default:          return "animate-pulse-glow";
  }
}

function getButtonStyle(
  buttonStyle: string | undefined,
  primaryColor: string,
  buttonTextColor: string,
  gradientStart?: string,
  gradientEnd?: string,
): React.CSSProperties {
  if (buttonStyle === "outline") {
    return { backgroundColor: "transparent", border: `2px solid ${primaryColor}`, color: primaryColor };
  }
  if (buttonStyle === "gradient") {
    return {
      background: `linear-gradient(135deg, ${gradientStart ?? primaryColor}, ${gradientEnd ?? primaryColor})`,
      color: buttonTextColor,
    };
  }
  return { backgroundColor: primaryColor, color: buttonTextColor };
}

export function FloatingCTA({
  label,
  ctaType,
  ctaTarget,
  sections,
  primaryColor,
  buttonTextColor = "#FFFFFF",
  animationType = "pulse-glow",
  buttonStyle = "solid",
  gradientStart,
  gradientEnd,
  onCTAClick,
}: FloatingCTAProps) {
  const btnStyle = getButtonStyle(buttonStyle, primaryColor, buttonTextColor, gradientStart, gradientEnd);
  const animClass = getAnimationClass(animationType);
  // Render the CTA as a real anchor (scroll / external / internal page); the
  // editor preview intercepts the click. Falls back to an inert button when the
  // target is empty/unsafe.
  const anchor = useCtaAnchorProps(ctaType, ctaTarget, sections);

  return (
    <div className="fixed bottom-4 right-4 md:bottom-6 md:right-6 z-40">
      {anchor ? (
        <Button
          size="lg"
          className={`shadow-2xl gap-2 text-sm md:text-base max-w-[calc(100vw-2rem)] whitespace-normal ${animClass}`}
          style={btnStyle}
          render={<a {...anchor} />}
        >
          <RichButtonLabel label={label} />
          <ArrowRight className="h-4 w-4 md:h-5 md:w-5" />
        </Button>
      ) : (
        <Button
          size="lg"
          onClick={onCTAClick}
          className={`shadow-2xl gap-2 text-sm md:text-base max-w-[calc(100vw-2rem)] whitespace-normal ${animClass}`}
          style={btnStyle}
        >
          <RichButtonLabel label={label} />
          <ArrowRight className="h-4 w-4 md:h-5 md:w-5" />
        </Button>
      )}
    </div>
  );
}
