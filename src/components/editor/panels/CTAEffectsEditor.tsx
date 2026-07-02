/**
 * @file CTAEffectsEditor.tsx
 * @description CTA button style controls — button style (solid / outline /
 * gradient), gradient direction, and dedicated gradient colors — with a live
 * button preview. Kept separate from EffectsEditor (card radius/shadow) since
 * those settings do not affect buttons.
 */

import type React from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toCSS } from "@/lib/colors";
import type { Page } from "@/types";
import type { EditorStoreApi } from "@/store";

interface CTAEffectsEditorProps {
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

/** Mirrors use-public-styles.getGradientStyle so the preview matches the site. */
function gradientCss(direction: string | undefined, start: string, end: string): string {
  switch (direction) {
    case "horizontal": return `linear-gradient(90deg, ${start}, ${end})`;
    case "vertical": return `linear-gradient(180deg, ${start}, ${end})`;
    case "radial": return `radial-gradient(circle, ${start}, ${end})`;
    case "diagonal":
    default: return `linear-gradient(135deg, ${start}, ${end})`;
  }
}

/** Resolves the preview button style from the page's CTA settings. */
function getButtonPreviewStyle(page: Page): React.CSSProperties {
  const buttonStyle = page.button_style ?? "solid";
  const accent = toCSS(page.color_accent ?? "#1B62F3");
  const buttonText = toCSS(page.color_button_text ?? "#FFFFFF");

  if (buttonStyle === "outline") {
    return { backgroundColor: "transparent", border: `2px solid ${accent}`, color: accent };
  }
  if (buttonStyle === "gradient") {
    const start = toCSS(page.button_gradient_start ?? page.color_primary ?? "#1B62F3");
    const end = toCSS(page.button_gradient_end ?? page.color_gradient_end ?? "#E992F0");
    return { background: gradientCss(page.gradient_direction, start, end), color: buttonText };
  }
  return { backgroundColor: accent, color: buttonText };
}

export function CTAEffectsEditor({ page, storeApi }: CTAEffectsEditorProps) {
  const up = (field: keyof Page, val: string) => {
    storeApi.getState().updatePage({ [field]: val });
  };

  const isGradient = (page.button_style ?? "solid") === "gradient";

  return (
    <div className="space-y-4">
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

      {isGradient && (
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

      {/* CTA Preview */}
      <div className="p-4 border rounded-lg bg-muted/30">
        <p className="text-sm font-medium mb-3">CTA Preview</p>
        <div className="flex justify-center">
          <button
            type="button"
            className="px-6 py-2.5 text-sm font-medium shadow-sm transition-all duration-300"
            style={{
              ...getButtonPreviewStyle(page),
              borderRadius: getBorderRadiusValue(page.card_border_radius ?? "large"),
            }}
          >
            Call to action
          </button>
        </div>
      </div>
    </div>
  );
}
