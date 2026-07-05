import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SafeHtml } from "@/components/shared/SafeHtml";
import { RichButtonLabel } from "@/components/shared/RichButtonLabel";
import { buildCtaAnchorProps } from "@/lib/public/cta-link";
import { usePreviewNav } from "@/components/public/PreviewNavContext";
import { usePreviewDocument } from "@/components/public/PreviewDocumentContext";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { t } from "@/lib/public/ui-strings";
import { pricingEffectiveColumns } from "@/lib/public/pricing-layout";

interface PricingTier {
  name?: string;
  price?: number;
  currency?: string;
  period?: string;
  features?: unknown[];
  ctaLabel?: string;
  ctaTarget?: string;
  highlighted?: boolean;
}

interface PricingSectionProps {
  tiers?: unknown[];
  columns?: number;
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
    ctaTarget: typeof o.ctaTarget === "string" ? o.ctaTarget : undefined,
    highlighted: typeof o.highlighted === "boolean" ? o.highlighted : undefined,
  };
}

const GRID_CLASS: Record<number, string> = {
  1: "max-w-md mx-auto",
  2: "grid-cols-1 md:grid-cols-2 max-w-3xl mx-auto",
  3: "grid-cols-1 md:grid-cols-2 lg:grid-cols-3",
  4: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4",
};

export default function PricingSection({ tiers = [], columns }: PricingSectionProps) {
  const previewNavigate = usePreviewNav();
  const previewDoc = usePreviewDocument();
  const lang = usePublicLanguageCode();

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
        const anchor = buildCtaAnchorProps("url", tier.ctaTarget, { previewNavigate, previewDoc });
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

          <Button
            className={`w-full ${
              tier.highlighted ? "bg-background text-foreground hover:bg-background/90" : ""
            }`}
            variant={tier.highlighted ? "secondary" : "default"}
            render={anchor ? <a {...anchor} /> : undefined}
          >
            <RichButtonLabel label={tier.ctaLabel ?? "Get Started"} />
          </Button>
        </div>
        );
      })}
    </div>
  );
}
