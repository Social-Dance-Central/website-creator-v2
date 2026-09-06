/**
 * @file DesignPanel.tsx
 * @description The "Branding" tab — the page-wide design system (logo, colour
 * presets, colours, typography, animations, card + button effects) built as a
 * single one-open-at-a-time <PanelList> of flat <PanelGroup>s, mirroring the
 * Pages / Sections tabs. Each group hosts one existing sub-editor; no data shape,
 * schema, or store-action changes — presentation only.
 */

import { Check, Image as ImageIcon, Palette, Paintbrush, Type, Sparkles, Square, MousePointerClick } from "lucide-react";
import { cn } from "@/lib/utils";
import { PanelGroup } from "@/components/editor/shared/PanelGroup";
import { PanelList } from "@/components/editor/shared/PanelList";
import {
  colourSummary,
  presetSummary,
  typographySummary,
} from "@/lib/editor/panel-summaries";
import { BrandMediaEditor } from "./BrandMediaEditor";
import { THEME_PRESETS } from "./ThemesEditor";
import { ColorsEditor } from "./ColorsEditor";
import { TypographyEditor } from "./TypographyEditor";
import { AnimationEditor } from "./AnimationEditor";
import { EffectsEditor } from "./EffectsEditor";
import { ButtonEffectsEditor } from "./ButtonEffectsEditor";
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
  if (style === "none") return "None";
  const entrance = SECTION_ANIMATION_LABELS[page.section_animation_type ?? "fade-up"] ?? "Fade Up";
  return `${entrance} · ${style}`;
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
  return `${radiusLabel} · ${kind}`;
}

/** The page-wide default button style, e.g. "Solid" / "Outline" / "Gradient". */
function buttonStyleSummary(page: Page): string {
  const style = page.button_style ?? "solid";
  return style.charAt(0).toUpperCase() + style.slice(1);
}

export function DesignPanel({ page, storeApi }: DesignPanelProps) {
  return (
    <PanelList scope="branding" defaultOpen="Brand" toolbar>
      <PanelGroup
        title="Brand"
        icon={ImageIcon}
        summary={page.logo ? "Logo set" : "No logo"}
      >
        <BrandMediaEditor page={page} storeApi={storeApi} />
      </PanelGroup>

      <PanelGroup title="Colour presets" icon={Paintbrush} summary={presetSummary(page)}>
        <div className="grid grid-cols-2 gap-2">
          {THEME_PRESETS.map((theme) => {
            const isActive =
              page.color_primary === theme.colors.color_primary &&
              page.color_background === theme.colors.color_background;
            return (
              <button
                key={theme.id}
                type="button"
                onClick={() => { storeApi.getState().updatePage(theme.colors); }}
                className={cn(
                  "rounded-chrome-lg border p-2 text-left transition-colors",
                  isActive
                    ? "border-chrome-accent ring-1 ring-chrome-accent"
                    : "border-chrome-line hover:border-chrome-accent/60",
                )}
              >
                <div
                  className="relative mb-1.5 h-14 overflow-hidden rounded-chrome-sm"
                  style={{ backgroundColor: theme.preview.bg }}
                >
                  <div
                    className="absolute bottom-1 left-1 right-1 h-7 rounded"
                    style={{ backgroundColor: theme.preview.card }}
                  />
                  <div
                    className="absolute left-2 top-2 h-3 w-8 rounded-full"
                    style={{ backgroundColor: theme.preview.primary }}
                  />
                  <div
                    className="absolute right-2 top-2 h-3 w-6 rounded-full"
                    style={{ backgroundColor: theme.preview.accent }}
                  />
                  {isActive && (
                    <span className="absolute right-1 top-1 flex size-4 items-center justify-center rounded-full bg-chrome-accent">
                      <Check className="size-2.5 text-white" />
                    </span>
                  )}
                </div>
                <p className="truncate text-[12px] font-semibold text-chrome-ink">{theme.name}</p>
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => {
            const light = THEME_PRESETS.find((t) => t.id === "light");
            if (light) storeApi.getState().updatePage(light.colors);
          }}
          className="self-start text-[11px] font-medium text-chrome-ink-3 underline-offset-2 hover:text-chrome-accent hover:underline"
        >
          Reset to default colours
        </button>
      </PanelGroup>

      <PanelGroup title="Colours" icon={Palette} summary={colourSummary(page)}>
        <ColorsEditor page={page} storeApi={storeApi} />
      </PanelGroup>

      <PanelGroup title="Typography" icon={Type} summary={typographySummary(page)}>
        <TypographyEditor page={page} storeApi={storeApi} hideHeading />
      </PanelGroup>

      <PanelGroup title="Animations" icon={Sparkles} summary={animationSummary(page)}>
        <AnimationEditor page={page} storeApi={storeApi} />
      </PanelGroup>

      <PanelGroup title="Card effects" icon={Square} summary={cardEffectSummary(page)}>
        <EffectsEditor page={page} storeApi={storeApi} />
      </PanelGroup>

      <PanelGroup title="Button effects" icon={MousePointerClick} summary={buttonStyleSummary(page)}>
        <ButtonEffectsEditor page={page} storeApi={storeApi} />
      </PanelGroup>
    </PanelList>
  );
}
