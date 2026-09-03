import type React from "react";
import { Button } from "@/components/ui/button";
import { RichButtonLabel } from "@/components/shared/RichButtonLabel";
import { useCtaAnchorProps } from "@/lib/public/cta-link";
import { cn } from "@/lib/utils";
import type { Section } from "@/types";
import type { ButtonConfig } from "@/schemas/button";

interface CtaButtonProps {
  /** Canonical per-button config. `subtitle` is NOT rendered here (owned by the
   *  Button section wrapper). */
  config: ButtonConfig;
  /** All sections — only needed to detect page-mode scroll targets. */
  sections?: Section[];
  getButtonStyle: (styleOverride?: string) => React.CSSProperties;
  getCtaAnimationClass: () => string;
  getAnimationSpeedClass: () => string;
  size?: "default" | "lg";
  /** Extra classes for the look (hero vs. button section differ). */
  className?: string;
  /** Entrance-stagger delay, e.g. "0.4s". */
  animationDelay?: string;
  /** Label used when `config.label` is empty (button section uses "Click Here"). */
  fallbackLabel?: string;
}

/**
 * Shared CTA renderer used by the hero and the standalone Button section.
 *
 * Resolves its own anchor via {@link useCtaAnchorProps} (so it CANNOT be used
 * inside a `.map()` — the hero inlines its per-button rendering instead). When
 * there is no usable target the base Button renders as an inert `<button>`,
 * preserving the null-target fallback.
 *
 * Intentionally renders NO icon: the hero never showed one, and the old Button
 * section's auto-icon is dropped here to unify the two surfaces.
 */
export function CtaButton({
  config,
  sections,
  getButtonStyle,
  getCtaAnimationClass,
  getAnimationSpeedClass,
  size = "lg",
  className,
  animationDelay,
  fallbackLabel,
}: CtaButtonProps) {
  const anchor = useCtaAnchorProps(config.type, config.target, sections);
  // secondary → base Button theme variant; every other style (solid/outline/
  // gradient/undefined) uses the "default" variant and gets its look from the
  // inline getButtonStyle result.
  const variant = config.style === "secondary" ? "secondary" : "default";
  const inlineStyle: React.CSSProperties = {
    ...getButtonStyle(config.style),
    ...(animationDelay ? { animationDelay } : {}),
  };

  return (
    <Button
      size={size}
      variant={variant}
      render={anchor ? <a {...anchor} /> : undefined}
      className={cn(getCtaAnimationClass(), getAnimationSpeedClass(), className)}
      style={inlineStyle}
    >
      <RichButtonLabel label={config.label || fallbackLabel} />
    </Button>
  );
}
