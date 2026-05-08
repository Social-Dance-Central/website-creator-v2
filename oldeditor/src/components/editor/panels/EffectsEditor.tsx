import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Wand2, Square, ArrowRight, MousePointer2, Sparkles } from "lucide-react";
import { Page } from "@/types/page";

interface EffectsEditorProps {
  page: Page;
  setPage: (page: Page) => void;
}

export const EffectsEditor = ({ page, setPage }: EffectsEditorProps) => {
  const updateField = (field: string, value: string | boolean) => {
    setPage({ ...page, [field]: value });
  };

  const getBorderRadiusValue = (style: string) => {
    switch (style) {
      case "none": return "0px";
      case "small": return "4px";
      case "medium": return "8px";
      case "large": return "16px";
      default: return "16px";
    }
  };

  // Get effect style - derive from legacy fields for backward compatibility
  const getEffectStyle = () => {
    if (page.card_effect_style) return page.card_effect_style;
    
    // Backward compatibility: derive from old fields
    if (page.card_glow_enabled === true) {
      return 'glow-medium';
    }
    const intensity = page.card_shadow_intensity || 'medium';
    if (intensity === 'none') return 'none';
    return `shadow-${intensity}`;
  };

  const getPreviewShadow = (style: string) => {
    switch (style) {
      case "none": return "none";
      case "shadow-subtle": return "0 2px 8px rgba(0,0,0,0.08)";
      case "shadow-medium": return "0 4px 16px rgba(0,0,0,0.12)";
      case "shadow-strong": return "0 8px 32px rgba(0,0,0,0.2)";
      default: return "0 4px 16px rgba(0,0,0,0.12)";
    }
  };

  const effectStyle = getEffectStyle();
  const isGlow = effectStyle.startsWith('glow-');

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold mb-4 flex items-center gap-2">
          <Wand2 className="h-5 w-5" />
          Visual Effects
        </h3>
      </div>

      {/* Card Border Radius */}
      <div className="space-y-3">
        <Label className="flex items-center gap-2">
          <Square className="h-4 w-4" />
          Card Corner Radius
        </Label>
        <Select
          value={page.card_border_radius || "large"}
          onValueChange={(value) => updateField("card_border_radius", value)}
        >
          <SelectTrigger>
            <SelectValue placeholder="Select radius" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">Sharp - No rounding</SelectItem>
            <SelectItem value="small">Small - 4px</SelectItem>
            <SelectItem value="medium">Medium - 8px</SelectItem>
            <SelectItem value="large">Large - 16px</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Unified Card Effect Style */}
      <div className="space-y-3">
        <Label className="flex items-center gap-2">
          <Sparkles className="h-4 w-4" />
          Card Effect Style
        </Label>
        <Select
          value={effectStyle}
          onValueChange={(value) => updateField("card_effect_style", value)}
        >
          <SelectTrigger>
            <SelectValue placeholder="Select effect" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">None - Flat design</SelectItem>
            <SelectItem value="shadow-subtle">Shadow - Subtle</SelectItem>
            <SelectItem value="shadow-medium">Shadow - Medium</SelectItem>
            <SelectItem value="shadow-strong">Shadow - Strong</SelectItem>
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">
          Standard drop shadow for depth
        </p>
      </div>

      {/* Gradient Direction */}
      <div className="space-y-3">
        <Label className="flex items-center gap-2">
          <ArrowRight className="h-4 w-4" />
          Gradient Direction
        </Label>
        <Select
          value={page.gradient_direction || "diagonal"}
          onValueChange={(value) => updateField("gradient_direction", value)}
        >
          <SelectTrigger>
            <SelectValue placeholder="Select direction" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="diagonal">↘ Diagonal</SelectItem>
            <SelectItem value="horizontal">→ Horizontal</SelectItem>
            <SelectItem value="vertical">↓ Vertical</SelectItem>
            <SelectItem value="radial">◉ Radial</SelectItem>
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">
          Direction of gradient backgrounds and effects
        </p>
      </div>

      {/* Button Style */}
      <div className="space-y-3">
        <Label className="flex items-center gap-2">
          <MousePointer2 className="h-4 w-4" />
          Button Style
        </Label>
        <Select
          value={page.button_style || "solid"}
          onValueChange={(value) => updateField("button_style", value)}
        >
          <SelectTrigger>
            <SelectValue placeholder="Select style" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="solid">Solid - Filled background</SelectItem>
            <SelectItem value="outline">Outline - Border only</SelectItem>
            <SelectItem value="gradient">Gradient - Color blend</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Preview Card */}
      <div className="mt-6 p-4 border rounded-lg bg-muted/30">
        <p className="text-sm font-medium mb-3">Effects Preview</p>
        <div 
          className={`p-4 bg-card text-card-foreground transition-all duration-300 ${isGlow ? `card-glow-${effectStyle.replace('glow-', '')}` : ''}`}
          style={{
            borderRadius: getBorderRadiusValue(page.card_border_radius || "large"),
            boxShadow: isGlow ? undefined : getPreviewShadow(effectStyle),
            '--glow-color': page.color_glow || page.color_primary || '#FF6B6B',
          } as React.CSSProperties}
        >
          <p className="text-sm font-medium">Sample Card</p>
          <p className="text-xs text-muted-foreground mt-1">
            {isGlow ? "Hover to see glow effect" : "Preview of radius and shadow"}
          </p>
          <div className="mt-3 flex gap-2">
            {page.button_style === "solid" && (
              <div className="px-3 py-1.5 text-xs rounded bg-primary text-primary-foreground">
                Solid
              </div>
            )}
            {page.button_style === "outline" && (
              <div className="px-3 py-1.5 text-xs rounded border-2 border-primary text-primary">
                Outline
              </div>
            )}
            {page.button_style === "gradient" && (
              <div 
                className="px-3 py-1.5 text-xs rounded text-white"
                style={{
                  background: `linear-gradient(135deg, ${page.color_primary || '#FF6B6B'}, ${page.color_gradient_end || '#FF8E53'})`
                }}
              >
                Gradient
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
