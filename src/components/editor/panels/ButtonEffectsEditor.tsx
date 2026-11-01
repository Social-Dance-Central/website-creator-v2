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
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { ChromeSwitchRow } from "@/components/editor/shared/ChromeSwitchRow";
import { PanelEyebrow } from "@/components/editor/shared/PanelGroup";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toCSS } from "@/lib/colors";
import { getGradientCss } from "@/hooks/public/use-public-styles";
import { useTranslation } from "react-i18next";
import type { Page } from "@/types";
import type { EditorStoreApi } from "@/store";
import { PanelNote } from "@/components/editor/shared/PanelNote";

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
  const { t } = useTranslation("editor");
  return (
    <FieldRow label={label} htmlFor={id} help={hint}>
      <Select value={value} onValueChange={(v) => { onChange(v ?? ""); }}>
        <SelectTrigger id={id}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {BUTTON_EFFECT_OPTIONS.map((opt) => (
            <SelectItem key={opt.value} value={opt.value}>{t(opt.label)}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </FieldRow>
  );
}

export function ButtonEffectsEditor({ page, storeApi }: ButtonEffectsEditorProps) {
  const { t } = useTranslation("editor");
  const up = (field: keyof Page, val: string) => {
    storeApi.getState().updatePage({ [field]: val });
  };

  return (
    <div className="space-y-4">
      <FieldRow
        label={t("Button style")}
        htmlFor="button_style"
        help={t('The default for every button ("Page default"); each button can override its own style.')}
      >
        <Select
          value={page.button_style ?? "solid"}
          onValueChange={(v) => { up("button_style", v ?? ""); }}
        >
          <SelectTrigger id="button_style">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="solid">{t("Solid — Filled background")}</SelectItem>
            <SelectItem value="outline">{t("Outline — Border only")}</SelectItem>
            <SelectItem value="gradient">{t("Gradient — Color blend")}</SelectItem>
          </SelectContent>
        </Select>
      </FieldRow>

      <FieldRow
        label={t("Gradient direction")}
        htmlFor="gradient_direction"
        help={t("Applies when a button uses the gradient style. Gradient colors live in Colors → Effects.")}
      >
        <Select
          value={page.gradient_direction ?? "diagonal"}
          onValueChange={(v) => { up("gradient_direction", v ?? ""); }}
        >
          <SelectTrigger id="gradient_direction">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="diagonal">{t("↘ Diagonal")}</SelectItem>
            <SelectItem value="horizontal">{t("→ Horizontal")}</SelectItem>
            <SelectItem value="vertical">{t("↓ Vertical")}</SelectItem>
            <SelectItem value="radial">{t("◉ Radial")}</SelectItem>
          </SelectContent>
        </Select>
      </FieldRow>

      <EffectStyleSelect
        id="button_animation_type"
        label={t("Button effect style")}
        hint={t("Attention animation + glow for section buttons (Button / Pricing / Links).")}
        value={page.button_animation_type ?? "pulse-glow"}
        onChange={(v) => { up("button_animation_type", v); }}
      />

      <ChromeSwitchRow
        label={t("Animate section buttons by default")}
        checked={(page.button_animation_default ?? "on") !== "off"}
        onChange={(on) => { up("button_animation_default", on ? "on" : "off"); }}
        help={t("Each section button can override this (Off / Default / On).")}
      />

      <EffectStyleSelect
        id="cta_animation_type"
        label={t("Main CTA effect style")}
        hint={t("Animation for the hero call-to-action buttons.")}
        value={page.cta_animation_type ?? "pulse-glow"}
        onChange={(v) => { up("cta_animation_type", v); }}
      />

      <EffectStyleSelect
        id="bottom_cta_animation_type"
        label={t("Footer CTA effect style")}
        hint={t("Animation for the bottom (footer) call-to-action.")}
        value={page.bottom_cta_animation_type ?? page.cta_animation_type ?? "pulse-glow"}
        onChange={(v) => { up("bottom_cta_animation_type", v); }}
      />

      <EffectStyleSelect
        id="floating_cta_animation_type"
        label={t("Floating CTA effect style")}
        hint={t("Animation for the floating call-to-action.")}
        value={page.floating_cta_animation_type ?? page.cta_animation_type ?? "pulse-glow"}
        onChange={(v) => { up("floating_cta_animation_type", v); }}
      />

      {/* CTA Preview — one button per effect style so all four can be compared. */}
      <div className="p-4 border border-chrome-line rounded-lg bg-chrome-surface-2">
        <PanelEyebrow>{t("CTA preview")}</PanelEyebrow>
        <div className="grid grid-cols-2 gap-x-4 gap-y-5 justify-items-center">
          {([
            { label: t("Button"), effect: page.button_animation_type ?? "pulse-glow" },
            { label: t("Main CTA"), effect: page.cta_animation_type ?? "pulse-glow" },
            { label: t("Footer CTA"), effect: page.bottom_cta_animation_type ?? page.cta_animation_type ?? "pulse-glow" },
            { label: t("Floating CTA"), effect: page.floating_cta_animation_type ?? page.cta_animation_type ?? "pulse-glow" },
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
              <PanelNote as="span">{item.effect === "none" ? t("no animation") : item.effect}</PanelNote>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
