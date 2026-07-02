/**
 * @file AnimationEditor.tsx
 * @description Animation style, speed, CTA and section entrance animation selectors.
 */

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

interface AnimationEditorProps {
  page: Page;
  storeApi: EditorStoreApi;
}

/** Shared option list for every CTA animation selector. */
const CTA_ANIMATION_OPTIONS: { value: string; label: string }[] = [
  { value: "none", label: "None" },
  { value: "pulse-glow", label: "Pulse Glow" },
  { value: "pulse", label: "Pulse" },
  { value: "bounce", label: "Bounce" },
  { value: "shake", label: "Shake" },
  { value: "heartbeat", label: "Heartbeat" },
];

export function AnimationEditor({ page, storeApi }: AnimationEditorProps) {
  const up = (field: keyof Page, val: string) => {
    storeApi.getState().updatePage({ [field]: val });
  };

  // Floating / bottom CTA animations fall back to the main CTA animation when unset.
  const mainCtaAnimation = page.cta_animation_type ?? "pulse-glow";
  const floatingCtaAnimation = page.floating_cta_animation_type ?? mainCtaAnimation;
  const bottomCtaAnimation = page.bottom_cta_animation_type ?? mainCtaAnimation;

  const ctaAnimationItems = CTA_ANIMATION_OPTIONS.map((opt) => (
    <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
  ));

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="animation_style">Animation Intensity</Label>
        <Select
          value={page.animation_style ?? "normal"}
          onValueChange={(v) => { up("animation_style", v ?? ""); }}
        >
          <SelectTrigger id="animation_style">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">None — No animations</SelectItem>
            <SelectItem value="subtle">Subtle — Minimal movement</SelectItem>
            <SelectItem value="normal">Normal — Balanced</SelectItem>
            <SelectItem value="dramatic">Dramatic — Bold effects</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-2">
        <Label htmlFor="animation_speed">Animation Speed</Label>
        <Select
          value={page.animation_speed ?? "normal"}
          onValueChange={(v) => { up("animation_speed", v ?? ""); }}
        >
          <SelectTrigger id="animation_speed">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="slow">Slow — 0.9s</SelectItem>
            <SelectItem value="normal">Normal — 0.6s</SelectItem>
            <SelectItem value="fast">Fast — 0.4s</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-2">
        <Label htmlFor="section_animation_type">Section Entrance</Label>
        <Select
          value={page.section_animation_type ?? "fade-up"}
          onValueChange={(v) => { up("section_animation_type", v ?? ""); }}
        >
          <SelectTrigger id="section_animation_type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">None</SelectItem>
            <SelectItem value="fade-up">Fade Up</SelectItem>
            <SelectItem value="fade-in">Fade In</SelectItem>
            <SelectItem value="slide-left">Slide from Left</SelectItem>
            <SelectItem value="slide-right">Slide from Right</SelectItem>
            <SelectItem value="zoom-in">Zoom In</SelectItem>
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">How sections appear when scrolling into view</p>
      </div>

      <div className="space-y-2">
        <Label htmlFor="cta_animation_type">Main CTA Animation</Label>
        <Select
          value={mainCtaAnimation}
          onValueChange={(v) => { up("cta_animation_type", v ?? ""); }}
        >
          <SelectTrigger id="cta_animation_type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>{ctaAnimationItems}</SelectContent>
        </Select>
      </div>

      <div className="space-y-2">
        <Label htmlFor="floating_cta_animation_type">Floating CTA Animation</Label>
        <Select
          value={floatingCtaAnimation}
          onValueChange={(v) => { up("floating_cta_animation_type", v ?? ""); }}
        >
          <SelectTrigger id="floating_cta_animation_type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>{ctaAnimationItems}</SelectContent>
        </Select>
      </div>

      <div className="space-y-2">
        <Label htmlFor="bottom_cta_animation_type">Bottom CTA Animation</Label>
        <Select
          value={bottomCtaAnimation}
          onValueChange={(v) => { up("bottom_cta_animation_type", v ?? ""); }}
        >
          <SelectTrigger id="bottom_cta_animation_type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>{ctaAnimationItems}</SelectContent>
        </Select>
      </div>

      {/* Animation Preview */}
      <div className="p-4 border rounded-lg bg-muted/30">
        <p className="text-sm font-medium mb-3">Animation Preview</p>
        <div className="flex gap-3">
          <div
            className={[
              "w-16 h-16 rounded-lg bg-primary flex items-center justify-center text-primary-foreground text-xs",
              page.cta_animation_type === "pulse-glow" ? "animate-pulse-glow" : "",
              page.cta_animation_type === "pulse" ? "animate-pulse" : "",
              page.cta_animation_type === "bounce" ? "animate-bounce" : "",
              page.cta_animation_type === "shake" ? "animate-shake" : "",
              page.cta_animation_type === "heartbeat" ? "animate-heartbeat" : "",
            ].join(" ")}
          >
            Main
          </div>
          <div
            className={[
              "w-16 h-16 rounded-lg bg-secondary flex items-center justify-center text-secondary-foreground text-xs",
              page.section_animation_type === "fade-up" ? "animate-fade-in-up" : "",
              page.section_animation_type === "fade-in" ? "animate-fade-in" : "",
              page.section_animation_type === "slide-left" ? "animate-slide-in-left" : "",
              page.section_animation_type === "slide-right" ? "animate-slide-in-right" : "",
              page.section_animation_type === "zoom-in" ? "animate-zoom-in" : "",
            ].join(" ")}
          >
            Section
          </div>
        </div>
      </div>
    </div>
  );
}
