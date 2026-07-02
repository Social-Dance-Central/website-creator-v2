/**
 * @file EffectsEditor.tsx
 * @description Card border radius, shadow/glow style, gradient direction, button style.
 */

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Page } from "@/types";
import type { EditorStoreApi } from "@/store";

interface EffectsEditorProps {
  page: Page;
  storeApi: EditorStoreApi;
}

function getBorderRadiusValue(style: string): string {
  switch (style) {
    case "none": return "0px";
    case "small": return "4px";
    case "medium": return "8px";
    case "large": return "16px";
    default: return "16px";
  }
}

function getPreviewShadow(style: string): string {
  switch (style) {
    case "none": return "none";
    case "shadow-subtle": return "0 2px 8px rgba(0,0,0,0.08)";
    case "shadow-medium": return "0 4px 16px rgba(0,0,0,0.12)";
    case "shadow-strong": return "0 8px 32px rgba(0,0,0,0.2)";
    // Glow styles are rendered via CSS class; no inline shadow for them
    default: return "none";
  }
}

function isGlowStyle(style: string): boolean {
  return style.startsWith("glow-");
}

export function EffectsEditor({ page, storeApi }: EffectsEditorProps) {
  const up = (field: keyof Page, val: string) => {
    storeApi.getState().updatePage({ [field]: val });
  };

  // Resolve effective effect style (mirrors v1 backward-compat logic)
  const effectStyle = (() => {
    if (page.card_effect_style) return page.card_effect_style;
    if (page.card_glow_enabled === true) return "glow-medium";
    const intensity = page.card_shadow_intensity ?? "medium";
    if (intensity === "none") return "none";
    return `shadow-${intensity}`;
  })();

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="card_border_radius">Card Corner Radius</Label>
        <Select
          value={page.card_border_radius ?? "large"}
          onValueChange={(v) => { up("card_border_radius", v ?? ""); }}
        >
          <SelectTrigger id="card_border_radius">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">Sharp — No rounding</SelectItem>
            <SelectItem value="small">Small — 4px</SelectItem>
            <SelectItem value="medium">Medium — 8px</SelectItem>
            <SelectItem value="large">Large — 16px</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-2">
        <Label htmlFor="card_effect_style">Card Effect Style</Label>
        <Select
          value={effectStyle}
          onValueChange={(v) => { up("card_effect_style", v ?? ""); }}
        >
          <SelectTrigger id="card_effect_style">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">None — Flat design</SelectItem>
            <SelectItem value="shadow-subtle">Shadow — Subtle</SelectItem>
            <SelectItem value="shadow-medium">Shadow — Medium</SelectItem>
            <SelectItem value="shadow-strong">Shadow — Strong</SelectItem>
            <SelectItem value="glow-subtle">Glow — Subtle</SelectItem>
            <SelectItem value="glow-medium">Glow — Medium</SelectItem>
            <SelectItem value="glow-strong">Glow — Strong</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* CTA Effects */}
      <div className="space-y-4 pt-2 border-t">
        <p className="text-sm font-medium">CTA Effects</p>

        <div className="space-y-2">
          <Label htmlFor="button_style">Button Style</Label>
          <Select
            value={page.button_style ?? "solid"}
            onValueChange={(v) => { up("button_style", v ?? ""); }}
          >
            <SelectTrigger id="button_style">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="solid">Solid — Filled background</SelectItem>
              <SelectItem value="outline">Outline — Border only</SelectItem>
              <SelectItem value="gradient">Gradient — Color blend</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {(page.button_style ?? "solid") === "gradient" && (
          <>
            <div className="space-y-2">
              <Label htmlFor="gradient_direction">Gradient Direction</Label>
              <Select
                value={page.gradient_direction ?? "diagonal"}
                onValueChange={(v) => { up("gradient_direction", v ?? ""); }}
              >
                <SelectTrigger id="gradient_direction">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="diagonal">↘ Diagonal</SelectItem>
                  <SelectItem value="horizontal">→ Horizontal</SelectItem>
                  <SelectItem value="vertical">↓ Vertical</SelectItem>
                  <SelectItem value="radial">◉ Radial</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">Gradient Start</Label>
                <div className="flex gap-1">
                  <Input
                    type="color"
                    value={page.button_gradient_start ?? page.color_primary ?? "#1B62F3"}
                    onChange={(e) => { up("button_gradient_start", e.target.value); }}
                    className="w-9 h-8 p-1"
                    aria-label="Button gradient start color"
                  />
                  <Input
                    value={page.button_gradient_start ?? page.color_primary ?? "#1B62F3"}
                    onChange={(e) => { up("button_gradient_start", e.target.value); }}
                    className="flex-1 text-xs"
                    aria-label="Button gradient start color hex value"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Gradient End</Label>
                <div className="flex gap-1">
                  <Input
                    type="color"
                    value={page.button_gradient_end ?? page.color_gradient_end ?? "#E992F0"}
                    onChange={(e) => { up("button_gradient_end", e.target.value); }}
                    className="w-9 h-8 p-1"
                    aria-label="Button gradient end color"
                  />
                  <Input
                    value={page.button_gradient_end ?? page.color_gradient_end ?? "#E992F0"}
                    onChange={(e) => { up("button_gradient_end", e.target.value); }}
                    className="flex-1 text-xs"
                    aria-label="Button gradient end color hex value"
                  />
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Effects Preview */}
      <div className="p-4 border rounded-lg bg-muted/30">
        <p className="text-sm font-medium mb-3">Effects Preview</p>
        <div
          className={`p-4 bg-card text-card-foreground transition-all duration-300${isGlowStyle(effectStyle) ? ` card-glow-${effectStyle.replace("glow-", "")}` : ""}`}
          style={{
            borderRadius: getBorderRadiusValue(page.card_border_radius ?? "large"),
            boxShadow: isGlowStyle(effectStyle) ? undefined : getPreviewShadow(effectStyle),
            ["--glow-color" as string]: page.color_glow ?? page.color_primary ?? "#6366f1",
          }}
        >
          <p className="text-sm font-medium">Sample Card</p>
          <p className="text-xs text-muted-foreground mt-1">
            {isGlowStyle(effectStyle) ? "Hover to see glow effect" : "Preview of radius and shadow"}
          </p>
          <div className="mt-3 flex gap-2">
            {(page.button_style ?? "solid") === "solid" && (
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
                  background: `linear-gradient(135deg, ${page.button_gradient_start ?? page.color_primary ?? "#1B62F3"}, ${page.button_gradient_end ?? page.color_gradient_end ?? "#E992F0"})`,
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
}
