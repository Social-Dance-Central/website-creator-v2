/**
 * @file LanguageSwitcherAppearance.tsx
 * @description Appearance options for the language switcher — position, display
 * style, and a live preview. The master enable toggle now lives on the enclosing
 * PanelGroup header (Settings tab), so this renders a FLAT body of options only,
 * disabled (not hidden) by the group when the switcher is off.
 */

import { useState } from "react";
import { Globe, Navigation, Maximize, Anchor, EyeOff } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { LanguageSwitcher } from "@/components/public/navigation/LanguageSwitcher";
import { PanelFieldLabel } from "@/components/editor/shared/PanelGroup";
import { cn } from "@/lib/utils";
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
  const currentPosition = (page.language_switcher_position ?? "navbar") as SwitcherPosition;
  const currentStyle = (page.language_switcher_style ?? "dropdown") as SwitcherStyle;

  // The switcher is only meaningful with 2+ languages.
  if (enabledLanguages.length <= 1) {
    return (
      <p className="text-[11px] text-chrome-ink-3">
        Add a second language to use the switcher.
      </p>
    );
  }

  return (
    <>
      {/* Position — 5-column grid including Hero */}
      <div>
        <PanelFieldLabel>Position</PanelFieldLabel>
        <div className="grid grid-cols-5 gap-1">
          {POSITION_OPTIONS.map((opt) => {
            const on = currentPosition === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                title={opt.description}
                onClick={() => { updatePage({ language_switcher_position: opt.value }); }}
                className={cn(
                  "flex flex-col items-center gap-1 rounded-chrome-sm border px-1 py-2 text-center text-[10px] font-semibold transition-colors",
                  on
                    ? "border-chrome-accent bg-chrome-accent-bg text-chrome-accent"
                    : "border-chrome-line text-chrome-ink-2 hover:border-chrome-accent/60",
                )}
              >
                {opt.icon}
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
        <p className="mt-1 text-[11px] text-chrome-ink-3">
          {POSITION_OPTIONS.find((o) => o.value === currentPosition)?.description}
        </p>
      </div>

      {/* Style — hidden when position is hidden */}
      {currentPosition !== "hidden" && (
        <div>
          <PanelFieldLabel>Display Style</PanelFieldLabel>
          <Select
            value={currentStyle}
            onValueChange={(v) => { updatePage({ language_switcher_style: v ?? undefined }); }}
          >
            <SelectTrigger className="h-9">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STYLE_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  <div>
                    <p className="text-[12.5px] font-medium text-chrome-ink">{opt.label}</p>
                    <p className="text-[11px] text-chrome-ink-3">{opt.description}</p>
                  </div>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {/* Live Preview — the switcher inherits the page's nav/page colors. */}
      {currentPosition !== "hidden" && (
        <div>
          <PanelFieldLabel>Preview</PanelFieldLabel>
          <div
            className="flex items-center justify-center rounded-chrome-sm border border-chrome-line p-4"
            style={{
              backgroundColor: page.color_background ?? "#0F172A",
              minHeight: "60px",
            }}
          >
            <LanguageSwitcher
              currentLanguage={previewLang}
              enabledLanguages={enabledLanguages}
              onLanguageChange={(lang) => { setPreviewLang(lang); }}
              textColor={page.color_text ?? "#FFFFFF"}
              backgroundColor={page.color_background ?? "#0F172A"}
              displayStyle={currentStyle}
            />
          </div>
        </div>
      )}
    </>
  );
}
