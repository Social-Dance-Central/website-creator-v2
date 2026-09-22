import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import type { PricingTier } from "@/types";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Trash2, Tag } from "lucide-react";
import { RichTextEditor } from "@/components/editor/shared/RichTextEditor";
import { ButtonConfigEditor } from "@/components/editor/shared/ButtonConfigEditor";
import { buttonConfigFromPricingTier, pricingTierFromButtonConfig } from "@/schemas/button";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { ChromeSwitchRow } from "@/components/editor/shared/ChromeSwitchRow";
import { ChromeItemList } from "@/components/editor/shared/ChromeItemList";
import { PanelFieldLabel } from "@/components/editor/shared/PanelGroup";
import {
  appendPrimitiveArrayItem,
  removePrimitiveArrayItem,
  replacePrimitiveArrayItem,
} from "@/lib/editor/primitive-array-identity";

interface PricingEditorProps {
  sectionId: string;
  pageId?: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
  sections?: { id: string; label: string }[];
}

const DEFAULT_TIER: PricingTier = {
  name: "New Plan",
  price: 0,
  currency: "$",
  period: "one-time",
  features: ["Feature 1"],
  ctaLabel: "Get Started",
  highlighted: false,
};

export default function PricingEditor({ content, onContentChange, sections, pageId }: PricingEditorProps) {
  const { t } = useTranslation("editor");
  const tiers = Array.isArray(content.tiers) ? (content.tiers as PricingTier[]) : [];
  const pricingColumns = typeof content.pricingColumns === "number" ? content.pricingColumns : 3;

  const updateTiers = (updated: PricingTier[]) => { onContentChange({ tiers: updated }); };

  const updateTier = <K extends keyof PricingTier>(index: number, field: K, value: PricingTier[K]) => {
    updateTiers(tiers.map((t, i) => (i === index ? { ...t, [field]: value } : t)));
  };

  // Merge a partial patch (from the shared button config adapter) into one tier.
  // Key-presence semantics: an explicit `undefined` clears that field.
  const updateTierPatch = (index: number, patch: Record<string, unknown>) => {
    updateTiers(tiers.map((t, i) => (i === index ? { ...t, ...patch } : t)));
  };

  const removeTier = (index: number) => { updateTiers(tiers.filter((_, i) => i !== index)); };

  const addFeature = (tierIndex: number) => {
    updateTiers(tiers.map((t, i) =>
      i === tierIndex ? { ...t, features: appendPrimitiveArrayItem(t.features, "") } : t,
    ));
  };

  const updateFeature = (tierIndex: number, featureIndex: number, value: string) => {
    updateTiers(tiers.map((t, i) => {
      if (i !== tierIndex) return t;
      return { ...t, features: replacePrimitiveArrayItem(t.features, featureIndex, value) };
    }));
  };

  const removeFeature = (tierIndex: number, featureIndex: number) => {
    updateTiers(tiers.map((t, i) =>
      i === tierIndex
        ? { ...t, features: removePrimitiveArrayItem(t.features, featureIndex) }
        : t,
    ));
  };

  return (
    <div className="space-y-4">
      <FieldRow label={t("Columns per row")}>
        <Select value={String(pricingColumns)} onValueChange={(v) => { onContentChange({ pricingColumns: Number(v) }); }}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="2">2</SelectItem>
            <SelectItem value="3">3</SelectItem>
            <SelectItem value="4">4</SelectItem>
          </SelectContent>
        </Select>
      </FieldRow>

      {/* Same shared repeatable-item shape as the Links view (ChromeItemList): one
          bordered block, a row per tier (icon · "Tier N" · delete) with all of the
          tier's fields in its line-2 control, and an inline Add row. */}
      <div className="space-y-2">
        <PanelFieldLabel>{t("Pricing tiers")}</PanelFieldLabel>
        <ChromeItemList
          items={tiers}
          getKey={(tier, i) => tier.id ?? String(i)}
          reorderable={false}
          onAdd={() => { updateTiers([...tiers, { ...DEFAULT_TIER, id: crypto.randomUUID() }]); }}
          addLabel={t("Add pricing tier")}
          emptyLabel={t("No pricing tiers yet.")}
          renderItem={(tier, index) => ({
            icon: <Tag />,
            label: tier.name || t("Tier {{n}}", { n: index + 1 }),
            onDelete: () => { removeTier(index); },
            name: (
              <span className="text-[13px] font-semibold text-chrome-ink">
                {t("Tier {{n}}", { n: index + 1 })}
              </span>
            ),
            control: (
              <div className="space-y-3">
                <ChromeSwitchRow
                  label={t("Featured")}
                  checked={tier.highlighted ?? false}
                  onChange={(v) => { updateTier(index, "highlighted", v); }}
                />

                <div className="grid grid-cols-2 gap-3">
                  <FieldRow label={t("Plan name")}>
                    <Input
                      value={tier.name}
                      onChange={(e) => { updateTier(index, "name", e.target.value); }}
                      placeholder={t("Pro Plan")}
                    />
                  </FieldRow>
                  <FieldRow label={t("Price")}>
                    <div className="flex gap-1">
                      <Select value={tier.currency} onValueChange={(v) => { updateTier(index, "currency", v ?? ""); }}>
                        <SelectTrigger className="w-16">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="$">$</SelectItem>
                          <SelectItem value="€">€</SelectItem>
                          <SelectItem value="£">£</SelectItem>
                          <SelectItem value="R$">R$</SelectItem>
                        </SelectContent>
                      </Select>
                      <Input
                        type="number"
                        value={tier.price}
                        onChange={(e) => { updateTier(index, "price", parseFloat(e.target.value) || 0); }}
                        className="flex-1"
                      />
                    </div>
                  </FieldRow>
                </div>

                <FieldRow label={t("Billing period")}>
                  <Select value={tier.period} onValueChange={(v) => { updateTier(index, "period", v ?? ""); }}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="one-time">{t("One-time")}</SelectItem>
                      <SelectItem value="month">{t("Per Month")}</SelectItem>
                      <SelectItem value="year">{t("Per Year")}</SelectItem>
                      <SelectItem value="event">{t("Per Event")}</SelectItem>
                    </SelectContent>
                  </Select>
                </FieldRow>

                <div className="space-y-2">
                  <PanelFieldLabel>{t("Features")}</PanelFieldLabel>
                  {tier.features.map((feature, fi) => (
                    <div key={fi} className="space-y-1 p-2 border border-chrome-line rounded-lg">
                      <div className="flex justify-between items-center">
                        <Label className="text-[length:var(--chrome-help-size)] font-medium text-chrome-ink-3">{t("Feature {{n}}", { n: fi + 1 })}</Label>
                        <Button variant="ghost" size="icon" onClick={() => { removeFeature(index, fi); }} className="text-chrome-danger hover:bg-chrome-danger-bg h-6 w-6">
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </div>
                      <RichTextEditor
                        content={feature}
                        onChange={(value) => { updateFeature(index, fi, value); }}
                        placeholder={t("Feature description")}
                        minHeight="60px"
                        pageId={pageId}
                      />
                    </div>
                  ))}
                  <Button variant="outline" size="sm" onClick={() => { addFeature(index); }}>
                    <Plus className="h-3 w-3 mr-1" />
                    {t("Add feature")}
                  </Button>
                </div>

                <ButtonConfigEditor
                  value={buttonConfigFromPricingTier(tier as unknown as Record<string, unknown>)}
                  onChange={(patch) => { updateTierPatch(index, pricingTierFromButtonConfig(patch)); }}
                  sections={sections}
                  showSubtitle={false}
                  showAnimate
                  idPrefix={`tier-${String(index)}`}
                />
              </div>
            ),
          })}
        />
      </div>
    </div>
  );
}
