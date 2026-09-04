import { CtaButtonView } from "@/components/public/shared/CtaButton";
import { buildCtaAnchorProps } from "@/lib/public/cta-link";
import { usePreviewNav } from "@/components/public/PreviewNavContext";
import { usePreviewDocument } from "@/components/public/PreviewDocumentContext";
import { usePublicStyles } from "@/hooks/public/use-public-styles";
import { normalizeActionType, normalizeButtonStyle, normalizeAnimate } from "@/schemas/button";
import type { Page, Section, EffectiveColors, StyleSettings } from "@/types";

interface LinkItem {
  label: string;
  type: string;
  target: string;
  style?: string;
  animate?: string;
}

interface LinksSectionProps {
  links?: unknown[];
  /** Page style settings — needed to build the shared button style helpers. */
  styleSettings: StyleSettings;
  /** Resolved color tokens — supplies accent/primary/gradient/buttonText. */
  effectiveColors: EffectiveColors;
  /** The resolved page — only for the dedicated CTA button gradient colors. */
  page?: Page;
  /** All sections — only needed to detect page-mode scroll targets. */
  sections?: Section[];
}

function toLinkItem(item: unknown): LinkItem | null {
  if (typeof item !== "object" || item === null) return null;
  const obj = item as Record<string, unknown>;
  if (typeof obj.label !== "string" || typeof obj.target !== "string") return null;
  return {
    label: obj.label,
    type: typeof obj.type === "string" ? obj.type : "url",
    target: obj.target,
    style: typeof obj.style === "string" ? obj.style : undefined,
    animate: typeof obj.animate === "string" ? obj.animate : undefined,
  };
}

export default function LinksSection({
  links = [],
  styleSettings,
  effectiveColors,
  page,
  sections,
}: LinksSectionProps) {
  const previewNavigate = usePreviewNav();
  const previewDoc = usePreviewDocument();
  const { getButtonStyle, getButtonAnimationClass, getAnimationSpeedClass } = usePublicStyles(styleSettings, {
    accent: effectiveColors.accent,
    primary: effectiveColors.primary,
    gradientStart: effectiveColors.gradientStart,
    gradientEnd: effectiveColors.gradientEnd,
    buttonText: effectiveColors.buttonText,
    buttonGradientStart: page?.button_gradient_start,
    buttonGradientEnd: page?.button_gradient_end,
  });
  const items = links.map(toLinkItem).filter((x): x is LinkItem => x !== null);

  if (!items.length) {
    return <p className="text-muted-foreground text-sm md:text-base">No links added yet</p>;
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 md:gap-4">
      {items.map((link, index) => {
        const anchor = buildCtaAnchorProps(
          normalizeActionType(link.type),
          link.target,
          { previewNavigate, previewDoc, sections },
        );
        const key = `${link.type}-${link.target}-${String(index)}`;
        return (
          <CtaButtonView
            key={key}
            config={{
              label: link.label,
              type: normalizeActionType(link.type),
              target: link.target,
              style: normalizeButtonStyle(link.style),
              animate: normalizeAnimate(link.animate),
            }}
            anchor={anchor}
            getButtonStyle={getButtonStyle}
            getCtaAnimationClass={getButtonAnimationClass}
            getAnimationSpeedClass={getAnimationSpeedClass}
            size="default"
            className="w-full whitespace-normal text-center"
          />
        );
      })}
    </div>
  );
}
