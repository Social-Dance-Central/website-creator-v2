/**
 * @file ColorsEditor.tsx
 * @description Color picker inputs for all page color fields.
 */

import { ColorField } from "@/components/editor/shared/ColorField";
import { PanelEyebrow } from "@/components/editor/shared/PanelGroup";
import { useTranslation } from "react-i18next";
import type { Page } from "@/types";
import type { EditorStoreApi } from "@/store";

interface ColorsEditorProps {
  page: Page;
  storeApi: EditorStoreApi;
}

export function ColorsEditor({ page, storeApi }: ColorsEditorProps) {
  const { t } = useTranslation("editor");
  const up = (field: keyof Page, val: string) => {
    storeApi.getState().updatePage({ [field]: val });
  };

  return (
    <div className="space-y-4">
      <div className="space-y-3">
        <PanelEyebrow>{t("Brand")}</PanelEyebrow>
        <div className="grid grid-cols-2 gap-3">
          <ColorField id="color_primary" label={t("Primary")} value={page.color_primary} defaultValue="#6366f1" onChange={(v) => { up("color_primary", v); }} />
          <ColorField id="color_secondary" label={t("Secondary")} value={page.color_secondary} defaultValue="#8b5cf6" onChange={(v) => { up("color_secondary", v); }} />
          <ColorField id="color_accent" label={t("Accent")} value={page.color_accent} defaultValue="#ec4899" onChange={(v) => { up("color_accent", v); }} />
        </div>
      </div>

      <div className="space-y-3">
        <PanelEyebrow>{t("Background")}</PanelEyebrow>
        <div className="grid grid-cols-2 gap-3">
          <ColorField id="color_background" label={t("Background")} value={page.color_background} defaultValue="#ffffff" onChange={(v) => { up("color_background", v); }} />
          <ColorField id="color_surface" label={t("Surface")} value={page.color_surface} defaultValue="#f9fafb" onChange={(v) => { up("color_surface", v); }} />
          <ColorField id="color_card" label={t("Card")} value={page.color_card} defaultValue="#ffffff" onChange={(v) => { up("color_card", v); }} />
        </div>
      </div>

      <div className="space-y-3">
        <PanelEyebrow>{t("Text")}</PanelEyebrow>
        <div className="grid grid-cols-2 gap-3">
          <ColorField id="color_text" label={t("Main Text")} value={page.color_text} defaultValue="#111827" onChange={(v) => { up("color_text", v); }} />
          <ColorField id="color_text_secondary" label={t("Secondary Text")} value={page.color_text_secondary} defaultValue="#6b7280" onChange={(v) => { up("color_text_secondary", v); }} />
          <ColorField id="color_heading" label={t("Heading")} value={page.color_heading} defaultValue="#111827" onChange={(v) => { up("color_heading", v); }} />
          <ColorField id="color_card_text" label={t("Card Text")} value={page.color_card_text} defaultValue="#111827" onChange={(v) => { up("color_card_text", v); }} />
        </div>
      </div>

      <div className="space-y-3">
        <PanelEyebrow>{t("Nav & Footer")}</PanelEyebrow>
        <div className="grid grid-cols-2 gap-3">
          <ColorField id="color_nav" label={t("Nav Background")} value={page.color_nav} defaultValue="#ffffff" onChange={(v) => { up("color_nav", v); }} />
          <ColorField id="color_nav_text" label={t("Nav Text")} value={page.color_nav_text} defaultValue="#111827" onChange={(v) => { up("color_nav_text", v); }} />
          <ColorField id="color_footer" label={t("Footer Background")} value={page.color_footer} defaultValue="#1f2937" onChange={(v) => { up("color_footer", v); }} />
          <ColorField id="color_footer_text" label={t("Footer Text")} value={page.color_footer_text} defaultValue="#ffffff" onChange={(v) => { up("color_footer_text", v); }} />
          <ColorField id="color_border" label={t("Border")} value={page.color_border} defaultValue="#e5e7eb" onChange={(v) => { up("color_border", v); }} />
        </div>
      </div>

      <div className="space-y-3">
        <PanelEyebrow>{t("Effects")}</PanelEyebrow>
        <div className="grid grid-cols-2 gap-3">
          {/* The gradient pair also drives button gradients. Editing either color
              clears the legacy per-page button_gradient_* override so these
              pickers take command (the old override had its own editor UI). */}
          <ColorField id="color_gradient_start" label={t("Gradient Start")} value={page.color_gradient_start} defaultValue={page.color_primary ?? "#6366f1"} onChange={(v) => { storeApi.getState().updatePage({ color_gradient_start: v, button_gradient_start: undefined }); }} />
          <ColorField id="color_gradient_end" label={t("Gradient End")} value={page.color_gradient_end} defaultValue="#e992f0" onChange={(v) => { storeApi.getState().updatePage({ color_gradient_end: v, button_gradient_end: undefined }); }} />
          <ColorField id="color_glow" label={t("Glow Color")} value={page.color_glow} defaultValue="#6366f1" onChange={(v) => { up("color_glow", v); }} />
          <ColorField id="color_hero_overlay" label={t("Hero Overlay")} value={page.color_hero_overlay} defaultValue="#000000" onChange={(v) => { up("color_hero_overlay", v); }} />
          <ColorField id="color_button_text" label={t("Button Text")} value={page.color_button_text} defaultValue="#ffffff" onChange={(v) => { up("color_button_text", v); }} />
          <ColorField id="color_link" label={t("Link")} value={page.color_link} defaultValue="#1b62f3" onChange={(v) => { up("color_link", v); }} />
        </div>
      </div>
    </div>
  );
}
