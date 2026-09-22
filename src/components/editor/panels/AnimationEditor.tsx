/**
 * @file AnimationEditor.tsx
 * @description Animation intensity, speed, and section entrance. Every button /
 * CTA effect style (Button / Main CTA / Footer CTA / Floating CTA) is configured
 * in Design → Button Effects, not here.
 */

import { FieldRow } from "@/components/editor/shared/FieldRow";
import { PanelEyebrow } from "@/components/editor/shared/PanelGroup";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useEffectiveColors } from "@/hooks/public/use-effective-colors";
import { hslToHex } from "@/lib/colors";
import { useTranslation } from "react-i18next";
import type { Page } from "@/types";
import type { EditorStoreApi } from "@/store";

interface AnimationEditorProps {
  page: Page;
  storeApi: EditorStoreApi;
}

export function AnimationEditor({ page, storeApi }: AnimationEditorProps) {
  const { t } = useTranslation("editor");
  const up = (field: keyof Page, val: string) => {
    storeApi.getState().updatePage({ [field]: val });
  };

  // Paint the preview using the page's real card colours (like a live section card)
  // rather than the neutral editor-chrome swatch, so the entrance animation previews
  // on the actual theme. Effective colours can be HSL — normalise to hex for inline style.
  const eff = useEffectiveColors(page);
  const toHex = (c: string) => (c && !c.startsWith("#") ? hslToHex(c) : c);

  return (
    <div className="space-y-4">
      <FieldRow label={t("Animation intensity")} htmlFor="animation_style">
        <Select
          value={page.animation_style ?? "normal"}
          onValueChange={(v) => { up("animation_style", v ?? ""); }}
        >
          <SelectTrigger id="animation_style">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">{t("None — No animations")}</SelectItem>
            <SelectItem value="subtle">{t("Subtle — Minimal movement")}</SelectItem>
            <SelectItem value="normal">{t("Normal — Balanced")}</SelectItem>
            <SelectItem value="dramatic">{t("Dramatic — Bold effects")}</SelectItem>
          </SelectContent>
        </Select>
      </FieldRow>

      <FieldRow label={t("Animation speed")} htmlFor="animation_speed">
        <Select
          value={page.animation_speed ?? "normal"}
          onValueChange={(v) => { up("animation_speed", v ?? ""); }}
        >
          <SelectTrigger id="animation_speed">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="slow">{t("Slow — 0.9s")}</SelectItem>
            <SelectItem value="normal">{t("Normal — 0.6s")}</SelectItem>
            <SelectItem value="fast">{t("Fast — 0.4s")}</SelectItem>
          </SelectContent>
        </Select>
      </FieldRow>

      <FieldRow label={t("Section entrance")} htmlFor="section_animation_type" help={t("How sections appear when scrolling into view")}>
        <Select
          value={page.section_animation_type ?? "fade-up"}
          onValueChange={(v) => { up("section_animation_type", v ?? ""); }}
        >
          <SelectTrigger id="section_animation_type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">{t("None")}</SelectItem>
            <SelectItem value="fade-up">{t("Fade Up")}</SelectItem>
            <SelectItem value="fade-in">{t("Fade In")}</SelectItem>
            <SelectItem value="slide-left">{t("Slide from Left")}</SelectItem>
            <SelectItem value="slide-right">{t("Slide from Right")}</SelectItem>
            <SelectItem value="zoom-in">{t("Zoom In")}</SelectItem>
          </SelectContent>
        </Select>
      </FieldRow>

      <FieldRow
        label={t("Page transition")}
        htmlFor="page_transition"
        help={t("Fade between pages on the published site (not shown in preview)")}
      >
        <Select
          value={page.page_transition ?? "relaxing"}
          onValueChange={(v) => { up("page_transition", v ?? ""); }}
        >
          <SelectTrigger id="page_transition">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="relaxing">{t("Relaxing — 800ms")}</SelectItem>
            <SelectItem value="sharp">{t("Sharp — 400ms")}</SelectItem>
            <SelectItem value="none">{t("None — No transition")}</SelectItem>
          </SelectContent>
        </Select>
      </FieldRow>

      {/* Section entrance preview (all button/CTA effect styles live in Button Effects). */}
      <div className="p-4 border border-chrome-line rounded-lg bg-chrome-surface-2">
        <PanelEyebrow>{t("Section entrance preview")}</PanelEyebrow>
        <div className="flex gap-3">
          <div
            style={{
              backgroundColor: toHex(eff.cardBg),
              color: toHex(eff.cardText),
              borderColor: toHex(eff.border),
            }}
            className={[
              "w-16 h-16 rounded-lg border flex items-center justify-center text-xs font-medium shadow-sm",
              page.section_animation_type === "fade-up" ? "animate-fade-in-up" : "",
              page.section_animation_type === "fade-in" ? "animate-fade-in" : "",
              page.section_animation_type === "slide-left" ? "animate-slide-in-left" : "",
              page.section_animation_type === "slide-right" ? "animate-slide-in-right" : "",
              page.section_animation_type === "zoom-in" ? "animate-zoom-in" : "",
            ].join(" ")}
          >
            {t("Section")}
          </div>
        </div>
      </div>
    </div>
  );
}
