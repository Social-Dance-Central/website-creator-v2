/**
 * @file FloatingCTA.tsx
 * @description Fixed floating call-to-action button at the bottom-right corner.
 */

import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RichButtonLabel } from "@/components/shared/RichButtonLabel";
import { useCtaAnchorProps } from "@/lib/public/cta-link";
import { getGradientCss } from "@/hooks/public/use-public-styles";
import type { Section } from "@/types";
import { APP_Z } from "@/components/public/app-layers";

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
  /** Page gradient_direction setting (diagonal/horizontal/vertical/radial). */
  gradientDirection?: string;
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
  gradientDirection?: string,
): React.CSSProperties {
  // `--cta-glow` = this button's OWN colour, consumed by the pulseGlow keyframe
  // (index.css) so the attention-glow tracks the button for every style instead
  // of the global card `--glow-color`. Mirrors usePublicStyles.getButtonStyle.
  if (buttonStyle === "secondary") {
    // The base Button variant="secondary" theme tokens provide the look.
    return {};
  }
  if (buttonStyle === "outline") {
    return {
      backgroundColor: "transparent",
      border: `2px solid ${primaryColor}`,
      color: primaryColor,
      "--cta-glow": primaryColor,
    } as React.CSSProperties;
  }
  if (buttonStyle === "gradient") {
    const start = gradientStart ?? primaryColor;
    return {
      background: getGradientCss(gradientDirection, start, gradientEnd ?? primaryColor),
      // Size + clip the gradient to the border box so the shared Button's 1px
      // transparent border doesn't show the gradient's clamped start/end colours
      // as a frame (see usePublicStyles.getButtonStyle).
      backgroundClip: "border-box",
      backgroundOrigin: "border-box",
      // Concrete fallback so an empty buttonTextColor still overwrites a prior
      // inline color (e.g. the outline accent) when toggling styles — otherwise
      // React leaves the stale color. Mirrors usePublicStyles.getButtonStyle.
      color: buttonTextColor || "var(--primary-foreground)",
      "--cta-glow": start,
    } as React.CSSProperties;
  }
  return {
    backgroundColor: primaryColor,
    color: buttonTextColor || "var(--primary-foreground)",
    "--cta-glow": primaryColor,
  } as React.CSSProperties;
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
  gradientDirection,
  onCTAClick,
}: FloatingCTAProps) {
  const btnStyle = getButtonStyle(buttonStyle, primaryColor, buttonTextColor, gradientStart, gradientEnd, gradientDirection);
  // secondary → base Button theme variant; every other style keeps "default"
  // and gets its look from the inline btnStyle (mirrors CtaButton).
  const variant = buttonStyle === "secondary" ? ("secondary" as const) : ("default" as const);
  const animClass = getAnimationClass(animationType);
  // Render the CTA as a real anchor (scroll / external / internal page); the
  // editor preview intercepts the click. Falls back to an inert button when the
  // target is empty/unsafe.
  const anchor = useCtaAnchorProps(ctaType, ctaTarget, sections);

  return (
    <div className={`fixed bottom-4 right-4 md:bottom-6 md:right-6 ${APP_Z.floating}`}>
      {anchor ? (
        <Button
          size="lg"
          variant={variant}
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
          variant={variant}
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
