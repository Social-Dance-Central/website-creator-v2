/**
 * @file AnimationEditor.tsx
 * @description Animation intensity, speed, and section entrance. Every button /
 * CTA effect style (Button / Main CTA / Footer CTA / Floating CTA) is configured
 * in Design → Button Effects, not here.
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

export function AnimationEditor({ page, storeApi }: AnimationEditorProps) {
  const up = (field: keyof Page, val: string) => {
    storeApi.getState().updatePage({ [field]: val });
  };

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
        <Label htmlFor="page_transition">Page Transition</Label>
        <Select
          value={page.page_transition ?? "relaxing"}
          onValueChange={(v) => { up("page_transition", v ?? ""); }}
        >
          <SelectTrigger id="page_transition">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="relaxing">Relaxing — 800ms</SelectItem>
            <SelectItem value="sharp">Sharp — 400ms</SelectItem>
            <SelectItem value="none">None — No transition</SelectItem>
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">Fade between pages on the published site (not shown in preview)</p>
      </div>

      {/* Section entrance preview (all button/CTA effect styles live in Button Effects). */}
      <div className="p-4 border rounded-lg bg-muted/30">
        <p className="text-sm font-medium mb-3">Section Entrance Preview</p>
        <div className="flex gap-3">
          <div
            className={[
              "w-16 h-16 rounded-lg bg-chrome-secondary flex items-center justify-center text-secondary-foreground text-xs",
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
