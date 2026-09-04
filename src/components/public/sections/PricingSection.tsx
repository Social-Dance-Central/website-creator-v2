import { Check } from "lucide-react";
import { SafeHtml } from "@/components/shared/SafeHtml";
import { CtaButtonView } from "@/components/public/shared/CtaButton";
import { buildCtaAnchorProps } from "@/lib/public/cta-link";
import { usePreviewNav } from "@/components/public/PreviewNavContext";
import { usePreviewDocument } from "@/components/public/PreviewDocumentContext";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { usePublicStyles } from "@/hooks/public/use-public-styles";
import { normalizeActionType, normalizeButtonStyle, normalizeAnimate } from "@/schemas/button";
import { t } from "@/lib/public/ui-strings";
import { pricingEffectiveColumns } from "@/lib/public/pricing-layout";
import type { Page, Section, EffectiveColors, StyleSettings } from "@/types";

interface PricingTier {
  name?: string;
  price?: number;
  currency?: string;
  period?: string;
  features?: unknown[];
  ctaLabel?: string;
  ctaType?: string;
  ctaTarget?: string;
  ctaStyle?: string;
  ctaAnimate?: string;
  highlighted?: boolean;
}

interface PricingSectionProps {
  tiers?: unknown[];
  columns?: number;
  /** Page style settings — needed to build the shared button style helpers. */
  styleSettings: StyleSettings;
  /** Resolved color tokens — supplies accent/primary/gradient/buttonText. */
  effectiveColors: EffectiveColors;
  /** The resolved page — only for the dedicated CTA button gradient colors. */
  page?: Page;
  /** All sections — only needed to detect page-mode scroll targets. */
  sections?: Section[];
}

function getPeriodLabel(period: string | undefined, lang: string): string {
  switch (period) {
    case "month": return t("perMonth", lang);
    case "year": return t("perYear", lang);
    case "event": return t("perEvent", lang);
    default: return "";
  }
}

function toTier(x: unknown): PricingTier {
  if (typeof x !== "object" || x === null) return {};
  const o = x as Record<string, unknown>;
  return {
    name: typeof o.name === "string" ? o.name : undefined,
    price: typeof o.price === "number" ? o.price : undefined,
    currency: typeof o.currency === "string" ? o.currency : undefined,
    period: typeof o.period === "string" ? o.period : undefined,
    features: Array.isArray(o.features)
      ? (o.features as unknown[]).filter((f): f is string => typeof f === "string")
      : [],
    ctaLabel: typeof o.ctaLabel === "string" ? o.ctaLabel : undefined,
    ctaType: typeof o.ctaType === "string" ? o.ctaType : undefined,
    ctaTarget: typeof o.ctaTarget === "string" ? o.ctaTarget : undefined,
    ctaStyle: typeof o.ctaStyle === "string" ? o.ctaStyle : undefined,
    ctaAnimate: typeof o.ctaAnimate === "string" ? o.ctaAnimate : undefined,
    highlighted: typeof o.highlighted === "boolean" ? o.highlighted : undefined,
  };
}

const GRID_CLASS: Record<number, string> = {
  1: "max-w-md mx-auto",
  2: "grid-cols-1 md:grid-cols-2 max-w-3xl mx-auto",
  3: "grid-cols-1 md:grid-cols-2 lg:grid-cols-3",
  4: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4",
};

export default function PricingSection({
  tiers = [],
  columns,
  styleSettings,
  effectiveColors,
  page,
  sections,
}: PricingSectionProps) {
  const previewNavigate = usePreviewNav();
  const previewDoc = usePreviewDocument();
  const lang = usePublicLanguageCode();
  const { getButtonStyle, getButtonAnimationClass, getAnimationSpeedClass } = usePublicStyles(styleSettings, {
    accent: effectiveColors.accent,
    primary: effectiveColors.primary,
    gradientStart: effectiveColors.gradientStart,
    gradientEnd: effectiveColors.gradientEnd,
    buttonText: effectiveColors.buttonText,
    buttonGradientStart: page?.button_gradient_start,
    buttonGradientEnd: page?.button_gradient_end,
  });

  if (!tiers.length) {
    return <p className="text-muted-foreground">No pricing tiers added yet</p>;
  }

  const normalizedTiers = tiers.map(toTier);

  // Columns per row (2/3/4, default 3), capped at the tier count so we never
  // render empty columns.
  const effectiveCols = pricingEffectiveColumns(normalizedTiers.length, columns);
  const gridClass: string = GRID_CLASS[effectiveCols] ?? "grid-cols-1 md:grid-cols-2 lg:grid-cols-3";

  return (
    <div className={`grid gap-4 md:gap-6 ${gridClass}`}>
      {normalizedTiers.map((tier, index) => {
        const anchor = buildCtaAnchorProps(
          normalizeActionType(tier.ctaType),
          tier.ctaTarget,
          { previewNavigate, previewDoc, sections },
        );
        // Coexist rule: an explicit per-tier style wins; otherwise fall back to
        // the legacy highlight-driven look (featured tier → secondary).
        const style =
          normalizeButtonStyle(tier.ctaStyle) ?? (tier.highlighted ? "secondary" : undefined);
        return (
        <div
          key={`${tier.name ?? "tier"}-${String(index)}`}
          className={`relative rounded-2xl p-6 md:p-8 flex flex-col ${
            tier.highlighted
              ? "bg-primary text-primary-foreground ring-2 ring-primary shadow-lg scale-[1.02]"
              : "bg-background/50 backdrop-blur-sm border border-border/50"
          }`}
        >
          {tier.highlighted && (
            <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-accent text-accent-foreground text-xs font-semibold px-3 py-1 rounded-full">
              {t("mostPopular", lang)}
            </div>
          )}

          <div className="text-center mb-6">
            <h3 className={`text-xl font-bold mb-2 ${tier.highlighted ? "" : "text-foreground"}`}>
              {tier.name ?? ""}
            </h3>
            <div className="flex items-baseline justify-center gap-1">
              <span className="text-4xl font-bold">
                {tier.currency ?? "$"}{tier.price ?? 0}
              </span>
              <span className={`text-sm ${tier.highlighted ? "opacity-80" : "text-muted-foreground"}`}>
                {getPeriodLabel(tier.period, lang)}
              </span>
            </div>
          </div>

          <ul className="space-y-3 flex-1 mb-6">
            {(tier.features ?? []).map((feature, fIndex) => (
              <li
                key={`${typeof feature === "string" ? feature : "f"}-${String(fIndex)}`}
                className="flex items-start gap-3"
              >
                <Check
                  className={`h-5 w-5 shrink-0 mt-0.5 ${
                    tier.highlighted ? "text-primary-foreground" : "text-primary"
                  }`}
                />
                <SafeHtml
                  html={typeof feature === "string" ? feature : ""}
                  mode="strict"
                  className={`rich-text prose prose-sm max-w-none prose-strong:text-inherit prose-em:text-inherit prose-hr:border-current [&>p]:m-0 ${
                    tier.highlighted ? "[&_*]:text-primary-foreground" : "[&_*]:text-foreground/80"
                  }`}
                />
              </li>
            ))}
          </ul>

          <CtaButtonView
            config={{
              label: tier.ctaLabel,
              type: normalizeActionType(tier.ctaType),
              target: tier.ctaTarget,
              style,
              animate: normalizeAnimate(tier.ctaAnimate),
            }}
            anchor={anchor}
            getButtonStyle={getButtonStyle}
            getCtaAnimationClass={getButtonAnimationClass}
            getAnimationSpeedClass={getAnimationSpeedClass}
            size="default"
            className={`w-full ${
              // Featured tier keeps its contrast look only while it uses the
              // implicit secondary variant (no explicit style override).
              tier.highlighted && normalizeButtonStyle(tier.ctaStyle) === undefined
                ? "bg-background text-foreground hover:bg-background/90"
                : ""
            }`}
            fallbackLabel="Get Started"
          />
        </div>
        );
      })}
    </div>
  );
}
