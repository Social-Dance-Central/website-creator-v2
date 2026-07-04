import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Trash2, X } from "lucide-react";
import { RichTextEditor } from "@/components/editor/shared/RichTextEditor";

interface PricingTier {
  name: string;
  price: number;
  currency: string;
  period: string;
  features: string[];
  ctaLabel: string;
  ctaTarget?: string;
  highlighted?: boolean;
}

interface PricingEditorProps {
  sectionId: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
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

export default function PricingEditor({ content, onContentChange }: PricingEditorProps) {
  const tiers = Array.isArray(content.tiers) ? (content.tiers as PricingTier[]) : [];
  const pricingColumns = typeof content.pricingColumns === "number" ? content.pricingColumns : 3;

  const updateTiers = (updated: PricingTier[]) => { onContentChange({ tiers: updated }); };

  const updateTier = <K extends keyof PricingTier>(index: number, field: K, value: PricingTier[K]) => {
    updateTiers(tiers.map((t, i) => (i === index ? { ...t, [field]: value } : t)));
  };

  const removeTier = (index: number) => { updateTiers(tiers.filter((_, i) => i !== index)); };

  const addFeature = (tierIndex: number) => {
    updateTiers(tiers.map((t, i) =>
      i === tierIndex ? { ...t, features: [...t.features, ""] } : t,
    ));
  };

  const updateFeature = (tierIndex: number, featureIndex: number, value: string) => {
    updateTiers(tiers.map((t, i) => {
      if (i !== tierIndex) return t;
      const features = [...t.features];
      features[featureIndex] = value;
      return { ...t, features };
    }));
  };

  const removeFeature = (tierIndex: number, featureIndex: number) => {
    updateTiers(tiers.map((t, i) =>
      i === tierIndex ? { ...t, features: t.features.filter((_, fi) => fi !== featureIndex) } : t,
    ));
  };

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <Label className="text-xs">Columns per row</Label>
        <Select value={String(pricingColumns)} onValueChange={(v) => { onContentChange({ pricingColumns: Number(v) }); }}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="2">2</SelectItem>
            <SelectItem value="3">3</SelectItem>
            <SelectItem value="4">4</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {tiers.map((tier, index) => (
        <Card key={index} className="p-4 space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">Tier {index + 1}</span>
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2">
                <Switch
                  checked={tier.highlighted ?? false}
                  onCheckedChange={(v) => { updateTier(index, "highlighted", v); }}
                />
                <Label className="text-xs cursor-pointer">Featured</Label>
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => { removeTier(index); }}
                className="text-destructive hover:text-destructive h-8 w-8"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs">Plan Name</Label>
              <Input
                value={tier.name}
                onChange={(e) => { updateTier(index, "name", e.target.value); }}
                placeholder="Pro Plan"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Price</Label>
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
            </div>
          </div>

          <div className="space-y-1">
            <Label className="text-xs">Billing Period</Label>
            <Select value={tier.period} onValueChange={(v) => { updateTier(index, "period", v ?? ""); }}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="one-time">One-time</SelectItem>
                <SelectItem value="month">Per Month</SelectItem>
                <SelectItem value="year">Per Year</SelectItem>
                <SelectItem value="event">Per Event</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label className="text-xs">Features</Label>
            {tier.features.map((feature, fi) => (
              <div key={fi} className="space-y-1 p-2 border rounded-lg">
                <div className="flex justify-between items-center">
                  <Label className="text-xs text-muted-foreground">Feature {fi + 1}</Label>
                  <Button variant="ghost" size="icon" onClick={() => { removeFeature(index, fi); }} className="h-6 w-6">
                    <X className="h-3 w-3" />
                  </Button>
                </div>
                <RichTextEditor
                  content={feature}
                  onChange={(value) => { updateFeature(index, fi, value); }}
                  placeholder="Feature description"
                  minHeight="60px"
                />
              </div>
            ))}
            <Button variant="outline" size="sm" onClick={() => { addFeature(index); }}>
              <Plus className="h-3 w-3 mr-1" />
              Add Feature
            </Button>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs">Button Label</Label>
              <Input
                value={tier.ctaLabel}
                onChange={(e) => { updateTier(index, "ctaLabel", e.target.value); }}
                placeholder="Get Started"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Button Link</Label>
              <Input
                value={tier.ctaTarget ?? ""}
                onChange={(e) => { updateTier(index, "ctaTarget", e.target.value); }}
                placeholder="https://..."
              />
            </div>
          </div>
        </Card>
      ))}

      <Button variant="outline" onClick={() => { updateTiers([...tiers, { ...DEFAULT_TIER }]); }} className="w-full">
        <Plus className="h-4 w-4 mr-2" />
        Add Pricing Tier
      </Button>
    </div>
  );
}
