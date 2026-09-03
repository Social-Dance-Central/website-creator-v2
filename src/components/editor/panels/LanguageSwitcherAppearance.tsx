/**
 * @file LanguageSwitcherAppearance.tsx
 * @description Controls for language switcher position and display style.
 * Restored: "Hero" position option, 5-column grid, and live preview panel.
 */

import { useState } from "react";
import { Globe, Navigation, Maximize, Anchor, EyeOff } from "lucide-react";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { LanguageSwitcher } from "@/components/public/navigation/LanguageSwitcher";
import { Switch } from "@/components/ui/switch";
import { ColorField } from "@/components/editor/shared/ColorField";
import type { Page } from "@/types";

type SwitcherPosition = "navbar" | "hero" | "floating" | "footer" | "hidden";
type SwitcherStyle = "dropdown" | "flags-only" | "full-names" | "compact";

const POSITION_OPTIONS: {
  value: SwitcherPosition;
  label: string;
  icon: React.ReactNode;
  description: string;
}[] = [
  {
    value: "navbar",
    label: "Navbar",
    icon: <Navigation className="h-4 w-4" />,
    description: "In the navigation bar",
  },
  {
    value: "hero",
    label: "Hero",
    icon: <Maximize className="h-4 w-4" />,
    description: "Below hero content",
  },
  {
    value: "floating",
    label: "Floating",
    icon: <Anchor className="h-4 w-4" />,
    description: "Fixed button (bottom-left)",
  },
  {
    value: "footer",
    label: "Footer",
    icon: <Globe className="h-4 w-4" />,
    description: "In the footer section",
  },
  {
    value: "hidden",
    label: "Hidden",
    icon: <EyeOff className="h-4 w-4" />,
    description: "Don't show switcher",
  },
];

const STYLE_OPTIONS: { value: SwitcherStyle; label: string; description: string }[] = [
  { value: "dropdown", label: "Dropdown", description: "Flag + code, opens dropdown" },
  { value: "flags-only", label: "Flags Only", description: "Row of flag icons" },
  { value: "full-names", label: "Full Names", description: "Flag + native language name" },
  { value: "compact", label: "Compact", description: "Click to cycle languages" },
];

interface LanguageSwitcherAppearanceProps {
  page: Page;
  updatePage: (updates: Partial<Page>) => void;
}

export function LanguageSwitcherAppearance({ page, updatePage }: LanguageSwitcherAppearanceProps) {
  const [previewLang, setPreviewLang] = useState(page.default_language ?? "en");

  const enabledLanguages = page.enabled_languages ?? ["en"];
  if (enabledLanguages.length <= 1) return null;

  const currentPosition = (page.language_switcher_position ?? "navbar") as SwitcherPosition;
  const currentStyle = (page.language_switcher_style ?? "dropdown") as SwitcherStyle;
  // Master opt-in — default off. Gates everything below (and every public render slot).
  const pickerEnabled = page.enable_language_picker === true;

  return (
    <div className="space-y-4">
      <h4 className="font-medium text-sm flex items-center gap-2">
        <Globe className="h-4 w-4 text-muted-foreground" />
        Language Switcher Appearance
      </h4>

      {/* Master enable toggle (default off) */}
      <div className="flex items-center justify-between gap-3">
        <div className="space-y-0.5">
          <Label htmlFor="enable-language-picker" className="text-sm">
            Show language picker
          </Label>
          <p className="text-xs text-muted-foreground">
            Let visitors switch languages on the published site. Off by default.
          </p>
        </div>
        <Switch
          id="enable-language-picker"
          checked={pickerEnabled}
          onCheckedChange={(checked) => { updatePage({ enable_language_picker: checked }); }}
        />
      </div>

      {!pickerEnabled ? null : (
      <>
      {/* Position — 5-column grid including Hero */}
      <div className="space-y-2">
        <Label className="text-xs text-muted-foreground">Position</Label>
        <div className="grid grid-cols-5 gap-1">
          {POSITION_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              title={opt.description}
              onClick={() => { updatePage({ language_switcher_position: opt.value }); }}
              className={[
                "flex flex-col items-center gap-1 p-2 rounded-lg border text-center transition-all text-xs font-medium",
                currentPosition === opt.value
                  ? "bg-primary text-primary-foreground border-primary"
                  : "bg-card hover:bg-accent border-border",
              ].join(" ")}
            >
              {opt.icon}
              <span className="text-[10px]">{opt.label}</span>
            </button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          {POSITION_OPTIONS.find((o) => o.value === currentPosition)?.description}
        </p>
      </div>

      {/* Style — hidden when position is hidden */}
      {currentPosition !== "hidden" && (
        <div className="space-y-2">
          <Label className="text-xs text-muted-foreground">Display Style</Label>
          <Select
            value={currentStyle}
            onValueChange={(v) => { updatePage({ language_switcher_style: v ?? undefined }); }}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STYLE_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  <div>
                    <p className="text-sm">{opt.label}</p>
                    <p className="text-xs text-muted-foreground">{opt.description}</p>
                  </div>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {/* Colors — optional overrides; blank = inherit nav/page colors */}
      {currentPosition !== "hidden" && (
        <div className="grid grid-cols-2 gap-2">
          <ColorField
            label="Text color"
            value={page.language_switcher_text_color}
            defaultValue={page.color_text ?? "#FFFFFF"}
            onChange={(val) => { updatePage({ language_switcher_text_color: val || undefined }); }}
            allowUnset
            placeholder="Auto"
          />
          <ColorField
            label="Background color"
            value={page.language_switcher_bg_color}
            defaultValue={page.color_background ?? "#0F172A"}
            onChange={(val) => { updatePage({ language_switcher_bg_color: val || undefined }); }}
            allowUnset
            placeholder="Auto"
          />
        </div>
      )}

      {/* Live Preview */}
      {currentPosition !== "hidden" && (
        <div className="space-y-2">
          <Label className="text-xs text-muted-foreground">Preview</Label>
          <div
            className="p-4 rounded-lg border flex items-center justify-center"
            style={{
              backgroundColor: page.language_switcher_bg_color ?? page.color_background ?? "#0F172A",
              minHeight: "60px",
            }}
          >
            <LanguageSwitcher
              currentLanguage={previewLang}
              enabledLanguages={enabledLanguages}
              onLanguageChange={(lang) => { setPreviewLang(lang); }}
              textColor={page.language_switcher_text_color ?? page.color_text ?? "#FFFFFF"}
              backgroundColor={page.language_switcher_bg_color ?? page.color_background ?? "#0F172A"}
              displayStyle={currentStyle}
            />
          </div>
        </div>
      )}
      </>
      )}
    </div>
  );
}
