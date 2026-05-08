import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Trash2, X } from "lucide-react";
import { RichTextEditor } from "../RichTextEditor";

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
  tiers?: PricingTier[];
  onChange: (tiers: PricingTier[]) => void;
  /** Page ID for storage path organization */
  pageId?: string;
  themeTextColor?: string;
  themeBackground?: string;
  themeCardBackground?: string;
}

export const PricingEditor = ({ tiers = [], onChange, pageId, themeTextColor, themeBackground, themeCardBackground }: PricingEditorProps) => {
  const addTier = () => {
    onChange([
      ...tiers,
      {
        name: "New Plan",
        price: 0,
        currency: "$",
        period: "one-time",
        features: ["Feature 1"],
        ctaLabel: "Get Started",
        highlighted: false,
      },
    ]);
  };

  const updateTier = <K extends keyof PricingTier>(index: number, field: K, value: PricingTier[K]) => {
    const updated = [...tiers];
    updated[index] = { ...updated[index], [field]: value };
    onChange(updated);
  };

  const removeTier = (index: number) => {
    onChange(tiers.filter((_, i) => i !== index));
  };

  const addFeature = (tierIndex: number) => {
    const updated = [...tiers];
    updated[tierIndex].features = [...(updated[tierIndex].features || []), ""];
    onChange(updated);
  };

  const updateFeature = (tierIndex: number, featureIndex: number, value: string) => {
    const updated = [...tiers];
    updated[tierIndex].features[featureIndex] = value;
    onChange(updated);
  };

  const removeFeature = (tierIndex: number, featureIndex: number) => {
    const updated = [...tiers];
    updated[tierIndex].features = updated[tierIndex].features.filter((_, i) => i !== featureIndex);
    onChange(updated);
  };

  return (
    <div className="space-y-4">
      {tiers.map((tier, index) => (
        <Card key={index} className="p-4 space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">Tier {index + 1}</span>
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-2">
                <Switch
                  checked={tier.highlighted || false}
                  onCheckedChange={(checked) => updateTier(index, "highlighted", checked)}
                />
                <Label className="text-xs">Featured</Label>
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => removeTier(index)}
                className="text-destructive hover:text-destructive h-8 w-8"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>Plan Name</Label>
              <Input
                value={tier.name}
                onChange={(e) => updateTier(index, "name", e.target.value)}
                placeholder="Pro Plan"
              />
            </div>
            <div className="space-y-2">
              <Label>Price</Label>
              <div className="flex gap-2">
                <Select value={tier.currency} onValueChange={(v) => updateTier(index, "currency", v)}>
                  <SelectTrigger className="w-20">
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
                  onChange={(e) => updateTier(index, "price", parseFloat(e.target.value) || 0)}
                  className="flex-1"
                />
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <Label>Billing Period</Label>
            <Select value={tier.period} onValueChange={(v) => updateTier(index, "period", v)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="one-time">One-time</SelectItem>
                <SelectItem value="month">Per Month</SelectItem>
                <SelectItem value="year">Per Year</SelectItem>
                <SelectItem value="event">Per Event</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label>Features</Label>
            <div className="space-y-2">
              {tier.features.map((feature, fIndex) => (
                <div key={fIndex} className="space-y-1 p-2 border rounded-lg">
                  <div className="flex justify-between items-center">
                    <Label className="text-xs text-muted-foreground">Feature {fIndex + 1}</Label>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => removeFeature(index, fIndex)}
                      className="h-6 w-6"
                    >
                      <X className="h-3 w-3" />
                    </Button>
                  </div>
                  <RichTextEditor
                    content={feature}
                    onChange={(value) => updateFeature(index, fIndex, value)}
                    placeholder="Feature description"
                    minHeight="60px"
                    pageId={pageId}
                    themeTextColor={themeTextColor}
                    themeBackground={themeBackground}
                    themeCardBackground={themeCardBackground}
                  />
                </div>
              ))}
              <Button variant="outline" size="sm" onClick={() => addFeature(index)}>
                <Plus className="h-3 w-3 mr-1" />
                Add Feature
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>Button Label</Label>
              <Input
                value={tier.ctaLabel}
                onChange={(e) => updateTier(index, "ctaLabel", e.target.value)}
                placeholder="Get Started"
              />
            </div>
            <div className="space-y-2">
              <Label>Button Link (optional)</Label>
              <Input
                value={tier.ctaTarget || ""}
                onChange={(e) => updateTier(index, "ctaTarget", e.target.value)}
                placeholder="https://..."
              />
            </div>
          </div>
        </Card>
      ))}

      <Button variant="outline" onClick={addTier} className="w-full">
        <Plus className="h-4 w-4 mr-2" />
        Add Pricing Tier
      </Button>
    </div>
  );
};
