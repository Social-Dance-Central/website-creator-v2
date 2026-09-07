import type React from "react";
import { Button } from "@/components/ui/button";
import { RichButtonLabel } from "@/components/shared/RichButtonLabel";
import type { CtaAnchorProps } from "@/lib/public/cta-link";

/** A single hero CTA button. Rendered only when `label` is non-empty. */
export interface HeroCtaButton {
  label?: string | null;
  /** Anchor props for this CTA (null when there is no usable target). */
  anchor?: CtaAnchorProps | null;
  /** Per-button visual style override; unset → global button style. */
  style?: string | null;
}

interface HeroCTAButtonsProps {
  /** Ordered hero CTAs (up to 4). Entries with an empty label are skipped. */
  buttons: HeroCtaButton[];
  getCtaAnimationClass: () => string;
  getAnimationSpeedClass: () => string;
  getButtonStyle: (styleOverride?: string) => React.CSSProperties;
  centered?: boolean;
}

export function HeroCTAButtons({
  buttons,
  getCtaAnimationClass,
  getAnimationSpeedClass,
  getButtonStyle,
  centered = true,
}: HeroCTAButtonsProps) {
  return (
    <div
      className={`flex flex-wrap items-center max-md:flex-col ${centered ? "justify-center" : "justify-start"} gap-4`}
    >
      {buttons.map((button, index) =>
        button.label ? (
          <Button
            key={index}
            size="lg"
            variant={button.style === "secondary" ? "secondary" : "default"}
            render={button.anchor ? <a {...button.anchor} /> : undefined}
            className={`text-lg px-6 sm:px-8 py-6 shadow-elegant max-w-full whitespace-normal text-center w-full md:w-auto min-h-[54px] md:min-h-0 ${getCtaAnimationClass()} ${getAnimationSpeedClass()}`}
            style={{ ...getButtonStyle(button.style ?? undefined), animationDelay: `${(0.4 + index * 0.1).toFixed(1)}s` }}
          >
            <RichButtonLabel label={button.label} />
          </Button>
        ) : null,
      )}
    </div>
  );
}
