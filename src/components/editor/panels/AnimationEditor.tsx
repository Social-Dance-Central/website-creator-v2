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
          onValueChange={(v) => { up("animation_style", v); }}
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
          onValueChange={(v) => { up("animation_speed", v); }}
        >
          <SelectTrigger id="animation_speed">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="slow">Slow — 0.5s</SelectItem>
            <SelectItem value="normal">Normal — 0.3s</SelectItem>
            <SelectItem value="fast">Fast — 0.15s</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-2">
        <Label htmlFor="section_animation_type">Section Entrance</Label>
        <Select
          value={page.section_animation_type ?? "fade-up"}
          onValueChange={(v) => { up("section_animation_type", v); }}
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
        <Label htmlFor="cta_animation_type">CTA Button Animation</Label>
        <Select
          value={page.cta_animation_type ?? "pulse-glow"}
          onValueChange={(v) => { up("cta_animation_type", v); }}
        >
          <SelectTrigger id="cta_animation_type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">None</SelectItem>
            <SelectItem value="pulse-glow">Pulse Glow</SelectItem>
            <SelectItem value="pulse">Pulse</SelectItem>
            <SelectItem value="bounce">Bounce</SelectItem>
            <SelectItem value="shake">Shake</SelectItem>
            <SelectItem value="heartbeat">Heartbeat</SelectItem>
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}
