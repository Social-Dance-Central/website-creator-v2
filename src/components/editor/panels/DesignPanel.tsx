/**
 * @file DesignPanel.tsx
 * @description The "Branding" tab — the page-wide design system (logo, colour
 * presets, colours, typography, animations, card + button effects) built as a
 * single one-open-at-a-time <PanelList> of flat <PanelGroup>s, mirroring the
 * Pages / Sections tabs. Each group hosts one existing sub-editor; no data shape,
 * schema, or store-action changes — presentation only.
 */

import { useState } from "react";
import { Check, Image as ImageIcon, Palette, Paintbrush, Type, Sparkles, Square, MousePointerClick, PanelTop, PanelBottom } from "lucide-react";
import { useTranslation } from "react-i18next";
import { i18nextEditor } from "@/i18n/i18n";
import { cn } from "@/lib/utils";
import { PanelGroup } from "@/components/editor/shared/PanelGroup";
import { PanelList } from "@/components/editor/shared/PanelList";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  colourSummary,
  presetSummary,
  typographySummary,
} from "@/lib/editor/panel-summaries";
import { BrandMediaEditor } from "./BrandMediaEditor";
import { NavbarEditor } from "./NavbarEditor";
import { COLOR_PRESETS, PRESET_COLOR_KEYS, type ColorPreset } from "@/lib/editor/color-presets";
import { ColorsEditor } from "./ColorsEditor";
import { TypographyEditor } from "./TypographyEditor";
import { AnimationEditor } from "./AnimationEditor";
import { EffectsEditor } from "./EffectsEditor";
import { ButtonEffectsEditor } from "./ButtonEffectsEditor";
import { FootbarEditor } from "./FootbarEditor";
import type { Page } from "@/types";
import type { EditorStoreApi } from "@/store";

interface DesignPanelProps {
  page: Page;
  storeApi: EditorStoreApi;
}

// ── Inline summaries (branding-specific; kept local per the panel-summaries
//    contract — only colour/preset/typography are shared there). ─────────────

const SECTION_ANIMATION_LABELS: Record<string, string> = {
  none: "None",
  "fade-up": "Fade Up",
  "fade-in": "Fade In",
  "slide-left": "Slide from Left",
  "slide-right": "Slide from Right",
  "zoom-in": "Zoom In",
};

/** e.g. "Fade Up · normal", or "None" when animations are switched off. */
function animationSummary(page: Page): string {
  const style = page.animation_style ?? "normal";
  if (style === "none") return i18nextEditor.t("None");
  const entrance = SECTION_ANIMATION_LABELS[page.section_animation_type ?? "fade-up"] ?? "Fade Up";
  return `${i18nextEditor.t(entrance)} · ${style}`;
}

/** e.g. "Large · shadow" — card corner radius + effect kind (mirrors EffectsEditor). */
function cardEffectSummary(page: Page): string {
  const radius = page.card_border_radius ?? "large";
  const radiusLabel = radius.charAt(0).toUpperCase() + radius.slice(1);
  const effectStyle = (() => {
    if (page.card_effect_style) return page.card_effect_style;
    if (page.card_glow_enabled === true) return "glow-medium";
    const intensity = page.card_shadow_intensity ?? "medium";
    if (intensity === "none") return "none";
    return `shadow-${intensity}`;
  })();
  const kind = effectStyle.startsWith("glow-")
    ? "glow"
    : effectStyle.startsWith("shadow-")
      ? "shadow"
      : "none";
  return `${i18nextEditor.t(radiusLabel)} · ${kind}`;
}

/** The page-wide default button style, e.g. "Solid" / "Outline" / "Gradient". */
function buttonStyleSummary(page: Page): string {
  const style = page.button_style ?? "solid";
  return i18nextEditor.t(style.charAt(0).toUpperCase() + style.slice(1));
}

/** e.g. "Solid · Large" — footer background type + vertical padding (mirrors FootbarEditor). */
function footbarSummary(page: Page): string {
  const bgType = page.footer_bg_type ?? "solid";
  const bgLabel = bgType.charAt(0).toUpperCase() + bgType.slice(1);
  const padding = page.footer_padding_y ?? "large";
  const paddingLabel = padding.charAt(0).toUpperCase() + padding.slice(1);
  return `${i18nextEditor.t(bgLabel)} · ${i18nextEditor.t(paddingLabel)}`;
}

/** e.g. "Sticky · CTA" — the headline navbar choices at a glance. */
function navbarSummary(page: Page): string {
  const parts = [page.nav_sticky === false ? i18nextEditor.t("Static") : i18nextEditor.t("Sticky")];
  const layoutLabel: Record<string, string> = {
    split: i18nextEditor.t("Split"),
    centered: i18nextEditor.t("Centered"),
    stacked: i18nextEditor.t("Stacked"),
  };
  const layoutPart = page.nav_layout ? layoutLabel[page.nav_layout] : undefined;
  if (layoutPart) parts.push(layoutPart);
  if (page.nav_show_cta === true) parts.push(i18nextEditor.t("CTA"));
  if (page.nav_show_progress === false) parts.push(i18nextEditor.t("no progress"));
  return parts.join(" · ");
}

export function DesignPanel({ page, storeApi }: DesignPanelProps) {
  const { t } = useTranslation("editor");
  const [pendingPreset, setPendingPreset] = useState<ColorPreset | null>(null);

  const applyPreset = (preset: ColorPreset) => {
    storeApi.getState().updatePage(preset.colors);
  };
  const norm = (v: unknown) => (typeof v === "string" ? v.trim().toLowerCase() : "");
  // Confirm only when applying the preset would overwrite a colour the user has
  // already set to a DIFFERENT value (a custom colour); an unchanged/blank palette
  // applies straight through with no dialog.
  const wouldOverrideCustom = (preset: ColorPreset) => {
    const rec = page as unknown as Record<string, unknown>;
    return PRESET_COLOR_KEYS.some((k) => {
      const cur = norm(rec[k]);
      return cur !== "" && cur !== norm(preset.colors[k]);
    });
  };
  const selectPreset = (preset: ColorPreset) => {
    if (wouldOverrideCustom(preset)) setPendingPreset(preset);
    else applyPreset(preset);
  };

  return (
    <>
    <PanelList scope="branding" toolbar>
      <PanelGroup id="brand"
        title={t("Brand")}
        icon={ImageIcon}
        summary={page.logo ? t("Logo set") : t("No logo")}
      >
        <BrandMediaEditor page={page} storeApi={storeApi} />
      </PanelGroup>

      <PanelGroup id="navbar" title={t("Navbar")} icon={PanelTop} summary={navbarSummary(page)}>
        <NavbarEditor page={page} storeApi={storeApi} />
      </PanelGroup>

      <PanelGroup id="colour-presets" title={t("Colour presets")} icon={Paintbrush} summary={presetSummary(page)}>
        <div className="grid grid-cols-2 gap-2">
          {COLOR_PRESETS.map((preset) => {
            const isActive =
              page.color_primary === preset.colors.color_primary &&
              page.color_background === preset.colors.color_background;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => { selectPreset(preset); }}
                className={cn(
                  "rounded-chrome-lg border p-2 text-left transition-colors",
                  isActive
                    ? "border-chrome-accent ring-1 ring-chrome-accent"
                    : "border-chrome-line hover:border-chrome-accent/60",
                )}
              >
                <div
                  className="relative mb-1.5 h-14 overflow-hidden rounded-chrome-sm"
                  style={{ backgroundColor: preset.preview.bg }}
                >
                  <div
                    className="absolute bottom-1 left-1 right-1 h-7 rounded"
                    style={{ backgroundColor: preset.preview.card }}
                  />
                  <div
                    className="absolute left-2 top-2 h-3 w-8 rounded-full"
                    style={{ backgroundColor: preset.preview.primary }}
                  />
                  <div
                    className="absolute right-2 top-2 h-3 w-6 rounded-full"
                    style={{ backgroundColor: preset.preview.accent }}
                  />
                  {isActive && (
                    <span className="absolute right-1 top-1 flex size-4 items-center justify-center rounded-full bg-chrome-accent">
                      <Check className="size-2.5 text-white" />
                    </span>
                  )}
                </div>
                <p className="truncate text-[12px] font-semibold text-chrome-ink">{t(preset.name)}</p>
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => {
            const light = COLOR_PRESETS.find((t) => t.id === "light");
            if (light) selectPreset(light);
          }}
          className="self-start text-[11px] font-medium text-chrome-ink-3 underline-offset-2 hover:text-chrome-accent hover:underline"
        >
          {t("Reset to default colours")}
        </button>
      </PanelGroup>

      <PanelGroup id="colours" title={t("Colours")} icon={Palette} summary={colourSummary(page)}>
        <ColorsEditor page={page} storeApi={storeApi} />
      </PanelGroup>

      <PanelGroup id="typography" title={t("Typography")} icon={Type} summary={typographySummary(page)}>
        <TypographyEditor page={page} storeApi={storeApi} hideHeading />
      </PanelGroup>

      <PanelGroup id="animations" title={t("Animations")} icon={Sparkles} summary={animationSummary(page)}>
        <AnimationEditor page={page} storeApi={storeApi} />
      </PanelGroup>

      <PanelGroup id="card-effects" title={t("Card effects")} icon={Square} summary={cardEffectSummary(page)}>
        <EffectsEditor page={page} storeApi={storeApi} />
      </PanelGroup>

      <PanelGroup id="button-effects" title={t("Button effects")} icon={MousePointerClick} summary={buttonStyleSummary(page)}>
        <ButtonEffectsEditor page={page} storeApi={storeApi} />
      </PanelGroup>

      <PanelGroup id="footbar" title={t("Footbar")} icon={PanelBottom} summary={footbarSummary(page)}>
        <FootbarEditor page={page} storeApi={storeApi} />
      </PanelGroup>
    </PanelList>

    <AlertDialog open={pendingPreset !== null} onOpenChange={(o) => { if (!o) setPendingPreset(null); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t("Apply the {{name}} preset?", { name: pendingPreset ? t(pendingPreset.name) : "" })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t("You’ve customised some colours. Applying this preset overwrites them with its palette — you can re-adjust individual colours afterwards.")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("Cancel")}</AlertDialogCancel>
          <AlertDialogAction
            onClick={() => { if (pendingPreset) applyPreset(pendingPreset); setPendingPreset(null); }}
          >
            {t("Apply preset")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    </>
  );
}
