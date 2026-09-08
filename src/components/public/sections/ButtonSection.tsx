import { usePublicStyles } from "@/hooks/public/use-public-styles";
import { CtaButton } from "@/components/public/shared/CtaButton";
import { normalizeActionType, normalizeButtonStyle, normalizeAnimate } from "@/schemas/button";
import type { Page, Section, EffectiveColors, StyleSettings } from "@/types";

interface ButtonSectionProps {
  buttonLabel?: string;
  buttonType?: string;
  buttonTarget?: string;
  buttonAlignment?: string;
  buttonStyle?: string;
  buttonSubtitle?: string;
  buttonAnimate?: string;
  /** Page style settings — needed to build the shared button style helpers. */
  styleSettings: StyleSettings;
  /** Resolved color tokens — supplies accent/primary/gradient/buttonText. */
  effectiveColors: EffectiveColors;
  /** The resolved page — only for the dedicated CTA button gradient colors. */
  page?: Page;
  /** All sections — only needed to detect page-mode scroll targets. */
  sections?: Section[];
}

/**
 * Standalone CTA button section. Renders through the shared {@link CtaButton} so
 * it offers the same style vocabulary as the hero CTAs (solid/outline/secondary/
 * gradient) and shares the global button-gradient + animation settings.
 *
 * Legacy values normalize on read (`buttonStyle: "primary"` → "solid",
 * `buttonType: "scroll"` → "scroll-to-section"). When `buttonStyle` is unset the
 * shared style helper falls back to the page's global button style.
 *
 * NOTE: the old auto-icon (external-link / whatsapp / arrow-down) is dropped here
 * to unify with the hero CTAs, which never rendered an icon.
 */
export default function ButtonSection({
  buttonLabel = "Click Here",
  buttonType,
  buttonTarget = "#",
  buttonAlignment = "center",
  buttonStyle,
  buttonSubtitle,
  buttonAnimate,
  styleSettings,
  effectiveColors,
  page,
  sections,
}: ButtonSectionProps) {
  const { getButtonStyle, getButtonAnimationClass, getAnimationSpeedClass } = usePublicStyles(
    styleSettings,
    {
      accent: effectiveColors.accent,
      primary: effectiveColors.primary,
      gradientStart: effectiveColors.gradientStart,
      gradientEnd: effectiveColors.gradientEnd,
      buttonText: effectiveColors.buttonText,
      buttonGradientStart: page?.button_gradient_start,
      buttonGradientEnd: page?.button_gradient_end,
    },
  );

  const safeAlignment =
    buttonAlignment === "left" ? "left" : buttonAlignment === "right" ? "right" : "center";

  const alignmentClass =
    safeAlignment === "center"
      ? "items-center text-center"
      : safeAlignment === "right"
        ? "items-end text-right"
        : "items-start text-left";

  return (
    <div className={`flex flex-col ${alignmentClass} py-4`}>
      {buttonSubtitle && (
        <p className="text-lg text-muted-foreground mb-4 max-w-md">{buttonSubtitle}</p>
      )}
      <CtaButton
        config={{
          label: buttonLabel,
          type: normalizeActionType(buttonType),
          target: buttonTarget,
          style: normalizeButtonStyle(buttonStyle),
          animate: normalizeAnimate(buttonAnimate),
        }}
        sections={sections}
        getButtonStyle={getButtonStyle}
        getCtaAnimationClass={getButtonAnimationClass}
        getAnimationSpeedClass={getAnimationSpeedClass}
        className="text-lg px-6 sm:px-8 py-3 shadow-elegant max-w-full whitespace-normal text-center w-full md:w-auto min-h-[54px] md:min-h-0"
        fallbackLabel="Click Here"
      />
    </div>
  );
}
