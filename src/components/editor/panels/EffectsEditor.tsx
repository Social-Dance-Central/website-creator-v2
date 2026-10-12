/**
 * @file EffectsEditor.tsx
 * @description Card border radius and shadow/glow style. Button styling
 * lives in its own ButtonEffectsEditor section.
 */

import { FieldRow } from "@/components/editor/shared/FieldRow";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useTranslation } from "react-i18next";
import { NEON_PANEL_SHADOW, NEON_PANEL_TINT } from "@/components/public/SectionWrapper";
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
    case "neon-panel": return NEON_PANEL_SHADOW;
    // Glow styles are rendered via CSS class; no inline shadow for them
    default: return "none";
  }
}

function isGlowStyle(style: string): boolean {
  return style.startsWith("glow-");
}

export function EffectsEditor({ page, storeApi }: EffectsEditorProps) {
  const { t } = useTranslation("editor");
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
      <FieldRow label={t("Card Corner Radius")} htmlFor="card_border_radius">
        <Select
          value={page.card_border_radius ?? "large"}
          onValueChange={(v) => { up("card_border_radius", v ?? ""); }}
        >
          <SelectTrigger id="card_border_radius">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">{t("Sharp — No rounding")}</SelectItem>
            <SelectItem value="small">{t("Small — 4px")}</SelectItem>
            <SelectItem value="medium">{t("Medium — 8px")}</SelectItem>
            <SelectItem value="large">{t("Large — 16px")}</SelectItem>
          </SelectContent>
        </Select>
      </FieldRow>

      <FieldRow label={t("Card Effect Style")} htmlFor="card_effect_style">
        <Select
          value={effectStyle}
          onValueChange={(v) => { up("card_effect_style", v ?? ""); }}
        >
          <SelectTrigger id="card_effect_style">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">{t("None — Flat design")}</SelectItem>
            <SelectItem value="shadow-subtle">{t("Shadow — Subtle")}</SelectItem>
            <SelectItem value="shadow-medium">{t("Shadow — Medium")}</SelectItem>
            <SelectItem value="shadow-strong">{t("Shadow — Strong")}</SelectItem>
            <SelectItem value="glow-subtle">{t("Glow — Subtle")}</SelectItem>
            <SelectItem value="glow-medium">{t("Glow — Medium")}</SelectItem>
            <SelectItem value="glow-strong">{t("Glow — Strong")}</SelectItem>
            <SelectItem value="neon-panel">{t("Neon panel")}</SelectItem>
          </SelectContent>
        </Select>
      </FieldRow>

      {/* Effects Preview */}
      <div className="p-4 border border-chrome-line rounded-lg bg-chrome-surface-2">
        <p className="text-sm font-medium mb-3">{t("Effects Preview")}</p>
        <div
          className={`p-4 bg-chrome-surface text-chrome-ink transition-all duration-300${isGlowStyle(effectStyle) ? ` card-glow-${effectStyle.replace("glow-", "")}` : ""}`}
          style={{
            borderRadius: getBorderRadiusValue(page.card_border_radius ?? "large"),
            boxShadow: isGlowStyle(effectStyle) ? undefined : getPreviewShadow(effectStyle),
            ...(effectStyle === "neon-panel" ? { backgroundImage: NEON_PANEL_TINT } : {}),
            ["--glow-color" as string]: page.color_glow ?? page.color_primary ?? "#6366f1",
          }}
        >
          <p className="text-sm font-medium">{t("Sample Card")}</p>
          <p className="text-xs text-chrome-ink-3 mt-1">
            {isGlowStyle(effectStyle) ? t("Hover to see glow effect") : t("Preview of radius and shadow")}
          </p>
        </div>
      </div>
    </div>
  );
}
