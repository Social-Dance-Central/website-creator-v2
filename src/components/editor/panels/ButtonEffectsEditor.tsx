/**
 * @file ButtonEffectsEditor.tsx
 * @description Default button styling + effect — the page-wide button style
 * (solid / outline / gradient, what "Page default" resolves to on every button),
 * the button effect animation ("Button Effect Style" → `cta_animation_type`,
 * the single place it is configured; it drives every button's attention
 * animation + glow), gradient direction, and a live preview. The gradient
 * COLORS live in Colors → Effects (color_gradient_start/color_gradient_end).
 * Kept separate from EffectsEditor (card radius/shadow) since those settings do
 * not affect buttons.
 */

import type React from "react";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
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

/** Shared attention-animation options for every effect-style selector. */
const BUTTON_EFFECT_OPTIONS: { value: string; label: string }[] = [
  { value: "none", label: "None" },
  { value: "pulse-glow", label: "Pulse Glow" },
  { value: "pulse", label: "Pulse" },
  { value: "bounce", label: "Bounce" },
  { value: "shake", label: "Shake" },
  { value: "heartbeat", label: "Heartbeat" },
];

/** Maps a button effect type to its animation utility class (for the preview). */
function buttonEffectClass(effect: string): string {
  switch (effect) {
    case "pulse-glow": return "animate-pulse-glow";
    case "pulse": return "animate-pulse";
    case "bounce": return "animate-bounce";
    case "shake": return "animate-shake";
    case "heartbeat": return "animate-heartbeat";
    default: return "";
  }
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

/** One "… Effect Style" animation-type selector, bound to a page field. */
function EffectStyleSelect({
  id,
  label,
  hint,
  value,
  onChange,
}: {
  id: string;
  label: string;
  hint?: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={(v) => { onChange(v ?? ""); }}>
        <SelectTrigger id={id}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {BUTTON_EFFECT_OPTIONS.map((opt) => (
            <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
          ))}
        </SelectContent>
      </Select>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function ButtonEffectsEditor({ page, storeApi }: ButtonEffectsEditorProps) {
  const up = (field: keyof Page, val: string) => {
    storeApi.getState().updatePage({ [field]: val });
  };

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
          Applies when a button uses the gradient style. Gradient colors live in Colors → Effects.
        </p>
      </div>

      <EffectStyleSelect
        id="button_animation_type"
        label="Button Effect Style"
        hint="Attention animation + glow for section buttons (Button / Pricing / Links)."
        value={page.button_animation_type ?? "pulse-glow"}
        onChange={(v) => { up("button_animation_type", v); }}
      />

      <div className="flex items-center justify-between rounded-lg border p-3">
        <div className="space-y-0.5 pr-3">
          <Label htmlFor="button_animation_default" className="cursor-pointer">Animate section buttons by default</Label>
          <p className="text-xs text-muted-foreground">Each section button can override this (Off / Default / On).</p>
        </div>
        <Switch
          id="button_animation_default"
          checked={(page.button_animation_default ?? "on") !== "off"}
          onCheckedChange={(on) => { up("button_animation_default", on ? "on" : "off"); }}
        />
      </div>

      <EffectStyleSelect
        id="cta_animation_type"
        label="Main CTA Effect Style"
        hint="Animation for the hero call-to-action buttons."
        value={page.cta_animation_type ?? "pulse-glow"}
        onChange={(v) => { up("cta_animation_type", v); }}
      />

      <EffectStyleSelect
        id="bottom_cta_animation_type"
        label="Footer CTA Effect Style"
        hint="Animation for the bottom (footer) call-to-action."
        value={page.bottom_cta_animation_type ?? page.cta_animation_type ?? "pulse-glow"}
        onChange={(v) => { up("bottom_cta_animation_type", v); }}
      />

      <EffectStyleSelect
        id="floating_cta_animation_type"
        label="Floating CTA Effect Style"
        hint="Animation for the floating call-to-action."
        value={page.floating_cta_animation_type ?? page.cta_animation_type ?? "pulse-glow"}
        onChange={(v) => { up("floating_cta_animation_type", v); }}
      />

      {/* CTA Preview — one button per effect style so all four can be compared. */}
      <div className="p-4 border rounded-lg bg-muted/30">
        <p className="text-sm font-medium mb-3">CTA Preview</p>
        <div className="grid grid-cols-2 gap-x-4 gap-y-5 justify-items-center">
          {([
            { label: "Button", effect: page.button_animation_type ?? "pulse-glow" },
            { label: "Main CTA", effect: page.cta_animation_type ?? "pulse-glow" },
            { label: "Footer CTA", effect: page.bottom_cta_animation_type ?? page.cta_animation_type ?? "pulse-glow" },
            { label: "Floating CTA", effect: page.floating_cta_animation_type ?? page.cta_animation_type ?? "pulse-glow" },
          ] as const).map((item) => (
            <div key={item.label} className="flex flex-col items-center gap-1.5">
              <button
                type="button"
                className={`px-5 py-2 text-sm font-medium shadow-sm transition-all duration-300 ${buttonEffectClass(item.effect)}`}
                style={{
                  ...getButtonPreviewStyle(page),
                  borderRadius: getBorderRadiusValue(page.card_border_radius ?? "large"),
                }}
              >
                {item.label}
              </button>
              <span className="text-[11px] text-muted-foreground">{item.effect === "none" ? "no animation" : item.effect}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
