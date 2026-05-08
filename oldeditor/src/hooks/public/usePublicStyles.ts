import { toCSS } from "@/lib/public/colorUtils";
import type { StyleSettings } from "@/types/page";

/**
 * Color properties required for style calculations
 */
interface StyleColors {
  accent: string;
  primary: string;
  gradientEnd: string;
  buttonText: string;
}

/**
 * Hook that provides style helper functions for public-facing pages.
 * Generates CSS class names and inline styles based on page settings.
 * 
 * @param settings - Style configuration from the page
 * @param colors - Color values for style calculations
 * @returns Object containing style helper functions
 * 
 * @example
 * const { getSectionAnimationClass, getButtonStyle } = usePublicStyles(settings, colors);
 * const animationClass = getSectionAnimationClass(); // "animate-fade-in-up"
 */
export const usePublicStyles = (settings: StyleSettings, colors: StyleColors) => {
  /**
   * Returns the animation speed modifier class
   * @returns CSS class for animation timing adjustment
   */
  const getAnimationSpeedClass = (): string => {
    if (settings.animationStyle === "none") return "";
    switch (settings.animationSpeed) {
      case "slow": return "animation-slow";
      case "fast": return "animation-fast";
      default: return "";
    }
  };

  /**
   * Returns the section entrance animation class
   * @returns CSS class for section reveal animation
   */
  const getSectionAnimationClass = (): string => {
    if (settings.animationStyle === "none") return "";
    switch (settings.sectionAnimationType) {
      case "none": return "";
      case "fade-in": return "animate-fade-in";
      case "slide-left": return "animate-slide-in-left";
      case "slide-right": return "animate-slide-in-right";
      case "zoom-in": return "animate-zoom-in";
      case "fade-up":
      default: return "animate-fade-in-up";
    }
  };

  /**
   * Returns the CTA button animation class
   * @returns CSS class for CTA button animation effect
   */
  const getCtaAnimationClass = (): string => {
    if (settings.animationStyle === "none") return "";
    switch (settings.ctaAnimationType) {
      case "none": return "";
      case "pulse": return "animate-pulse";
      case "bounce": return "animate-bounce";
      case "shake": return "animate-shake";
      case "heartbeat": return "animate-heartbeat";
      case "pulse-glow":
      default: return "animate-pulse-glow";
    }
  };

  /**
   * Returns the border radius value for cards
   * @returns CSS border-radius value
   */
  const getBorderRadiusValue = (): string => {
    switch (settings.cardBorderRadius) {
      case "none": return "0px";
      case "small": return "4px";
      case "medium": return "8px";
      case "large": return "16px";
      default: return "16px";
    }
  };

  /**
   * Returns the box shadow value for cards
   * @returns CSS box-shadow value
   */
  const getShadowValue = (): string => {
    switch (settings.cardShadowIntensity) {
      case "none": return "none";
      case "subtle": return "0 2px 8px rgba(0,0,0,0.08)";
      case "medium": return "0 4px 16px rgba(0,0,0,0.12)";
      case "strong": return "0 8px 32px rgba(0,0,0,0.2)";
      default: return "0 4px 16px rgba(0,0,0,0.12)";
    }
  };

  /**
   * Generates a CSS gradient string based on direction setting
   * @param start - Start color of the gradient
   * @param end - End color of the gradient
   * @returns CSS gradient string
   */
  const getGradientStyle = (start: string, end: string): string => {
    switch (settings.gradientDirection) {
      case "horizontal": return `linear-gradient(90deg, ${start}, ${end})`;
      case "vertical": return `linear-gradient(180deg, ${start}, ${end})`;
      case "radial": return `radial-gradient(circle, ${start}, ${end})`;
      case "diagonal":
      default: return `linear-gradient(135deg, ${start}, ${end})`;
    }
  };

  /**
   * Returns inline style object for buttons based on button style setting
   * @returns React CSSProperties object for button styling
   */
  const getButtonStyle = (): React.CSSProperties => {
    if (settings.buttonStyle === "outline") {
      return {
        backgroundColor: "transparent",
        border: `2px solid ${toCSS(colors.accent)}`,
        color: toCSS(colors.accent),
      };
    }
    if (settings.buttonStyle === "gradient") {
      return {
        background: getGradientStyle(toCSS(colors.primary), toCSS(colors.gradientEnd)),
        color: colors.buttonText,
      };
    }
    return {
      backgroundColor: toCSS(colors.accent),
      color: colors.buttonText,
    };
  };

  return {
    getAnimationSpeedClass,
    getSectionAnimationClass,
    getCtaAnimationClass,
    getBorderRadiusValue,
    getShadowValue,
    getGradientStyle,
    getButtonStyle,
  };
};
