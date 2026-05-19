/**
 * @file EffectsEditor.tsx
 * @description Card border radius, shadow/glow style, gradient direction, button style.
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

interface EffectsEditorProps {
  page: Page;
  storeApi: EditorStoreApi;
}

export function EffectsEditor({ page, storeApi }: EffectsEditorProps) {
  const up = (field: keyof Page, val: string) => {
    storeApi.getState().updatePage({ [field]: val });
  };

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="card_border_radius">Card Corner Radius</Label>
        <Select
          value={page.card_border_radius ?? "large"}
          onValueChange={(v) => { up("card_border_radius", v); }}
        >
          <SelectTrigger id="card_border_radius">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">Sharp — No rounding</SelectItem>
            <SelectItem value="small">Small — 4px</SelectItem>
            <SelectItem value="medium">Medium — 8px</SelectItem>
            <SelectItem value="large">Large — 16px</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-2">
        <Label htmlFor="card_effect_style">Card Effect Style</Label>
        <Select
          value={page.card_effect_style ?? "shadow-medium"}
          onValueChange={(v) => { up("card_effect_style", v); }}
        >
          <SelectTrigger id="card_effect_style">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">None — Flat design</SelectItem>
            <SelectItem value="shadow-subtle">Shadow — Subtle</SelectItem>
            <SelectItem value="shadow-medium">Shadow — Medium</SelectItem>
            <SelectItem value="shadow-strong">Shadow — Strong</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-2">
        <Label htmlFor="gradient_direction">Gradient Direction</Label>
        <Select
          value={page.gradient_direction ?? "diagonal"}
          onValueChange={(v) => { up("gradient_direction", v); }}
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
      </div>

      <div className="space-y-2">
        <Label htmlFor="button_style">Button Style</Label>
        <Select
          value={page.button_style ?? "solid"}
          onValueChange={(v) => { up("button_style", v); }}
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
      </div>
    </div>
  );
}
