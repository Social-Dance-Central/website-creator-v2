/**
 * @file ColorsEditor.tsx
 * @description Color picker inputs for all page color fields.
 */

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Page } from "@/types";
import type { EditorStoreApi } from "@/store";

interface ColorsEditorProps {
  page: Page;
  storeApi: EditorStoreApi;
}

interface ColorFieldProps {
  id: string;
  label: string;
  value: string | undefined;
  defaultValue: string;
  onChange: (val: string) => void;
}

function ColorField({ id, label, value, defaultValue, onChange }: ColorFieldProps) {
  const current = value ?? defaultValue;
  return (
    <div className="space-y-1">
      <Label htmlFor={id} className="text-xs">{label}</Label>
      <div className="flex gap-2">
        <Input
          id={id}
          type="color"
          value={current}
          onChange={(e) => { onChange(e.target.value); }}
          className="w-10 h-8 p-1 cursor-pointer flex-shrink-0"
        />
        <Input
          type="text"
          value={current}
          onChange={(e) => { onChange(e.target.value); }}
          className="flex-1 text-xs h-8"
          placeholder={defaultValue}
        />
      </div>
    </div>
  );
}

export function ColorsEditor({ page, storeApi }: ColorsEditorProps) {
  const up = (field: keyof Page, val: string) => {
    storeApi.getState().updatePage({ [field]: val });
  };

  return (
    <div className="space-y-4">
      <div className="space-y-3">
        <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Brand</p>
        <div className="grid grid-cols-2 gap-3">
          <ColorField id="color_primary" label="Primary" value={page.color_primary} defaultValue="#6366f1" onChange={(v) => { up("color_primary", v); }} />
          <ColorField id="color_secondary" label="Secondary" value={page.color_secondary} defaultValue="#8b5cf6" onChange={(v) => { up("color_secondary", v); }} />
          <ColorField id="color_accent" label="Accent" value={page.color_accent} defaultValue="#ec4899" onChange={(v) => { up("color_accent", v); }} />
        </div>
      </div>

      <div className="space-y-3">
        <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Background</p>
        <div className="grid grid-cols-2 gap-3">
          <ColorField id="color_background" label="Background" value={page.color_background} defaultValue="#ffffff" onChange={(v) => { up("color_background", v); }} />
          <ColorField id="color_surface" label="Surface" value={page.color_surface} defaultValue="#f9fafb" onChange={(v) => { up("color_surface", v); }} />
          <ColorField id="color_card" label="Card" value={page.color_card} defaultValue="#ffffff" onChange={(v) => { up("color_card", v); }} />
        </div>
      </div>

      <div className="space-y-3">
        <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Text</p>
        <div className="grid grid-cols-2 gap-3">
          <ColorField id="color_text" label="Main Text" value={page.color_text} defaultValue="#111827" onChange={(v) => { up("color_text", v); }} />
          <ColorField id="color_text_secondary" label="Secondary Text" value={page.color_text_secondary} defaultValue="#6b7280" onChange={(v) => { up("color_text_secondary", v); }} />
          <ColorField id="color_heading" label="Heading" value={page.color_heading} defaultValue="#111827" onChange={(v) => { up("color_heading", v); }} />
          <ColorField id="color_card_text" label="Card Text" value={page.color_card_text} defaultValue="#111827" onChange={(v) => { up("color_card_text", v); }} />
        </div>
      </div>

      <div className="space-y-3">
        <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Nav & Footer</p>
        <div className="grid grid-cols-2 gap-3">
          <ColorField id="color_nav" label="Nav Background" value={page.color_nav} defaultValue="#ffffff" onChange={(v) => { up("color_nav", v); }} />
          <ColorField id="color_nav_text" label="Nav Text" value={page.color_nav_text} defaultValue="#111827" onChange={(v) => { up("color_nav_text", v); }} />
          <ColorField id="color_footer" label="Footer Background" value={page.color_footer} defaultValue="#1f2937" onChange={(v) => { up("color_footer", v); }} />
          <ColorField id="color_border" label="Border" value={page.color_border} defaultValue="#e5e7eb" onChange={(v) => { up("color_border", v); }} />
        </div>
      </div>

      <div className="space-y-3">
        <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Effects</p>
        <div className="grid grid-cols-2 gap-3">
          <ColorField id="color_gradient_end" label="Gradient End" value={page.color_gradient_end} defaultValue="#e992f0" onChange={(v) => { up("color_gradient_end", v); }} />
          {/* Card glow follows the Primary brand color (see use-effective-colors),
              so no separate Glow picker — it would be a no-op. */}
          <ColorField id="color_hero_overlay" label="Hero Overlay" value={page.color_hero_overlay} defaultValue="#000000" onChange={(v) => { up("color_hero_overlay", v); }} />
          <ColorField id="color_button_text" label="Button Text" value={page.color_button_text} defaultValue="#ffffff" onChange={(v) => { up("color_button_text", v); }} />
          <ColorField id="color_link" label="Link" value={page.color_link} defaultValue="#1b62f3" onChange={(v) => { up("color_link", v); }} />
        </div>
      </div>
    </div>
  );
}
