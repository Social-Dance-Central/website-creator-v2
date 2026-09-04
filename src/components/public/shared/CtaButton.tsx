import type React from "react";
import { Button } from "@/components/ui/button";
import { RichButtonLabel } from "@/components/shared/RichButtonLabel";
import { useCtaAnchorProps, type CtaAnchorProps } from "@/lib/public/cta-link";
import { cn } from "@/lib/utils";
import type { Section } from "@/types";
import type { ButtonConfig } from "@/schemas/button";

interface CtaButtonViewProps {
  /** Canonical per-button config. `subtitle` is NOT rendered here (owned by the
   *  section wrapper). */
  config: ButtonConfig;
  /** Precomputed anchor props (or null for an inert control). Passed in — rather
   *  than resolved via a hook — so this component is safe inside a `.map()`. */
  anchor: CtaAnchorProps | null;
  getButtonStyle: (styleOverride?: string) => React.CSSProperties;
  /** Optional animation-class helpers. `getCtaAnimationClass` receives the
   *  per-button animate override (`config.animate`) so Off/Default/On resolves. */
  getCtaAnimationClass?: (animateOverride?: string) => string;
  getAnimationSpeedClass?: () => string;
  size?: "default" | "lg";
  /** Extra classes for the look (hero vs. button section differ). */
  className?: string;
  /** Entrance-stagger delay, e.g. "0.4s". */
  animationDelay?: string;
  /** Label used when `config.label` is empty (button section uses "Click Here"). */
  fallbackLabel?: string;
}

/**
 * Hook-free presentational CTA button. Takes a precomputed `anchor` so it can be
 * rendered inside a `.map()` (Pricing tiers, Links list) — the caller resolves
 * anchors per item with the pure {@link buildCtaAnchorProps}. Single-use callers
 * should use {@link CtaButton} instead, which resolves the anchor for you.
 *
 * secondary → base Button theme variant; every other style (solid/outline/
 * gradient/undefined) uses the "default" variant and gets its look from the
 * inline getButtonStyle result. When `anchor` is null the base Button renders as
 * an inert `<button>`. Intentionally renders NO icon, to unify all button
 * surfaces on one look.
 */
export function CtaButtonView({
  config,
  anchor,
  getButtonStyle,
  getCtaAnimationClass,
  getAnimationSpeedClass,
  size = "lg",
  className,
  animationDelay,
  fallbackLabel,
}: CtaButtonViewProps) {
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
      className={cn(getCtaAnimationClass?.(config.animate), getAnimationSpeedClass?.(), className)}
      style={inlineStyle}
    >
      <RichButtonLabel label={config.label || fallbackLabel} />
    </Button>
  );
}

interface CtaButtonProps extends Omit<CtaButtonViewProps, "anchor" | "getCtaAnimationClass" | "getAnimationSpeedClass"> {
  /** All sections — only needed to detect page-mode scroll targets. */
  sections?: Section[];
  getCtaAnimationClass: (animateOverride?: string) => string;
  getAnimationSpeedClass: () => string;
}

/**
 * Shared CTA renderer used by the hero and the standalone Button section.
 *
 * Resolves its own anchor via {@link useCtaAnchorProps} (so it CANNOT be used
 * inside a `.map()` — list surfaces render {@link CtaButtonView} with a
 * per-item anchor instead), then delegates to {@link CtaButtonView}.
 */
export function CtaButton({ config, sections, ...rest }: CtaButtonProps) {
  const anchor = useCtaAnchorProps(config.type, config.target, sections);
  return <CtaButtonView config={config} anchor={anchor} {...rest} />;
}
