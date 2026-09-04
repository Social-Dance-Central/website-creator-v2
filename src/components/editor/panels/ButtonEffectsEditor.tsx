/**
 * @file ButtonEffectsEditor.tsx
 * @description Default button styling — the page-wide button style (solid /
 * outline / gradient, what "Page default" resolves to on every button),
 * gradient direction, and a live preview. The gradient COLORS live in
 * Colors → Effects (color_gradient_start/color_gradient_end). Kept separate
 * from EffectsEditor (card radius/shadow) since those settings do not affect
 * buttons.
 */

import type React from "react";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toCSS } from "@/lib/colors";
import { getGradientCss } from "@/hooks/public/use-public-styles";
import type { Page } from "@/types";
import type { EditorStoreApi } from "@/store";

interface ButtonEffectsEditorProps {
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

/** Resolves the preview button style from the page's button settings. */
function getButtonPreviewStyle(page: Page): React.CSSProperties {
  const buttonStyle = page.button_style ?? "solid";
  const accent = toCSS(page.color_accent ?? "#1B62F3");
  const buttonText = toCSS(page.color_button_text ?? "#FFFFFF");

  if (buttonStyle === "outline") {
    return { backgroundColor: "transparent", border: `2px solid ${accent}`, color: accent };
  }
  if (buttonStyle === "gradient") {
    const start = toCSS(page.button_gradient_start ?? page.color_gradient_start ?? page.color_primary ?? "#1B62F3");
    const end = toCSS(page.button_gradient_end ?? page.color_gradient_end ?? "#E992F0");
    return { background: getGradientCss(page.gradient_direction, start, end), color: buttonText };
  }
  return { backgroundColor: accent, color: buttonText };
}

export function ButtonEffectsEditor({ page, storeApi }: ButtonEffectsEditorProps) {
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
        <p className="text-xs text-muted-foreground">
          The default for every button ("Page default"); each button can override its own style.
        </p>
      </div>

      {isGradient && (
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
          <p className="text-xs text-muted-foreground">
            Gradient colors live in Colors → Effects.
          </p>
        </div>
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
