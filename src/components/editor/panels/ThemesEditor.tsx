import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Check, Palette } from "lucide-react";
import type { Page } from "@/types";
import type { EditorStoreApi } from "@/store";

interface ThemesEditorProps {
  page: Page;
  storeApi: EditorStoreApi;
}

interface ThemeColors {
  color_primary: string;
  color_secondary: string;
  color_accent: string;
  color_background: string;
  color_text: string;
  color_border: string;
  color_card: string;
  color_text_secondary: string;
  color_footer: string;
  color_surface: string;
  color_heading: string;
  color_card_text: string;
  color_nav: string;
  color_nav_text: string;
  color_gradient_end: string;
  color_hero_overlay: string;
  color_button_text: string;
  color_link: string;
  color_glow: string;
}

export interface ThemePreset {
  id: string;
  name: string;
  description: string;
  colors: ThemeColors;
  preview: {
    bg: string;
    card: string;
    primary: string;
    accent: string;
  };
}

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: "light",
    name: "Light Mode",
    description: "Clean, bright, and professional",
    colors: {
      color_primary: "#3B82F6",
      color_secondary: "#E5E7EB",
      color_accent: "#2563EB",
      color_background: "#FFFFFF",
      color_text: "#1F2937",
      color_border: "#E5E7EB",
      color_card: "#F9FAFB",
      color_text_secondary: "#6B7280",
      color_footer: "#1F2937",
      color_surface: "#F3F4F6",
      color_heading: "#111827",
      color_card_text: "#1F2937",
      color_nav: "#FFFFFF",
      color_nav_text: "#1F2937",
      color_gradient_end: "#8B5CF6",
      color_hero_overlay: "#000000",
      color_button_text: "#FFFFFF",
      color_link: "#3B82F6",
      color_glow: "#3B82F6",
    },
    preview: { bg: "#FFFFFF", card: "#F9FAFB", primary: "#3B82F6", accent: "#2563EB" },
  },
  {
    id: "dark",
    name: "Dark Mode",
    description: "Sleek, modern, and easy on the eyes",
    colors: {
      color_primary: "#8B5CF6",
      color_secondary: "#1E293B",
      color_accent: "#A78BFA",
      color_background: "#0F172A",
      color_text: "#F1F5F9",
      color_border: "#334155",
      color_card: "#1E293B",
      color_text_secondary: "#94A3B8",
      color_footer: "#020617",
      color_surface: "#1E293B",
      color_heading: "#F8FAFC",
      color_card_text: "#E2E8F0",
      color_nav: "#0F172A",
      color_nav_text: "#F1F5F9",
      color_gradient_end: "#EC4899",
      color_hero_overlay: "#000000",
      color_button_text: "#FFFFFF",
      color_link: "#A78BFA",
      color_glow: "#8B5CF6",
    },
    preview: { bg: "#0F172A", card: "#1E293B", primary: "#8B5CF6", accent: "#A78BFA" },
  },
  {
    id: "elegant",
    name: "Elegant",
    description: "Sophisticated gold and cream tones",
    colors: {
      color_primary: "#B8860B",
      color_secondary: "#F5F0E1",
      color_accent: "#DAA520",
      color_background: "#FFFEF7",
      color_text: "#1C1917",
      color_border: "#E7E5E4",
      color_card: "#FEF9E7",
      color_text_secondary: "#78716C",
      color_footer: "#1C1917",
      color_surface: "#FAF5EB",
      color_heading: "#1C1917",
      color_card_text: "#292524",
      color_nav: "#FFFEF7",
      color_nav_text: "#1C1917",
      color_gradient_end: "#CD853F",
      color_hero_overlay: "#1C1917",
      color_button_text: "#FFFFFF",
      color_link: "#B8860B",
      color_glow: "#DAA520",
    },
    preview: { bg: "#FFFEF7", card: "#FEF9E7", primary: "#B8860B", accent: "#DAA520" },
  },
  {
    id: "bold",
    name: "Bold",
    description: "Vibrant colors that stand out",
    colors: {
      color_primary: "#FF6B6B",
      color_secondary: "#F1F5F9",
      color_accent: "#FF8E53",
      color_background: "#FFFFFF",
      color_text: "#1A1F3A",
      color_border: "#E2E8F0",
      color_card: "#F8F9FA",
      color_text_secondary: "#64748B",
      color_footer: "#1A1F3A",
      color_surface: "#F1F5F9",
      color_heading: "#1A1F3A",
      color_card_text: "#1A1F3A",
      color_nav: "#FFFFFF",
      color_nav_text: "#1A1F3A",
      color_gradient_end: "#FF8E53",
      color_hero_overlay: "#1A1F3A",
      color_button_text: "#FFFFFF",
      color_link: "#FF6B6B",
      color_glow: "#FF6B6B",
    },
    preview: { bg: "#FFFFFF", card: "#F8F9FA", primary: "#FF6B6B", accent: "#FF8E53" },
  },
  {
    id: "ocean",
    name: "Ocean",
    description: "Calming blues and teals",
    colors: {
      color_primary: "#0891B2",
      color_secondary: "#CCFBF1",
      color_accent: "#06B6D4",
      color_background: "#F0FDFA",
      color_text: "#134E4A",
      color_border: "#99F6E4",
      color_card: "#CCFBF1",
      color_text_secondary: "#2DD4BF",
      color_footer: "#134E4A",
      color_surface: "#E0FBF4",
      color_heading: "#0F3D3A",
      color_card_text: "#134E4A",
      color_nav: "#F0FDFA",
      color_nav_text: "#134E4A",
      color_gradient_end: "#2DD4BF",
      color_hero_overlay: "#0F172A",
      color_button_text: "#FFFFFF",
      color_link: "#0891B2",
      color_glow: "#06B6D4",
    },
    preview: { bg: "#F0FDFA", card: "#CCFBF1", primary: "#0891B2", accent: "#06B6D4" },
  },
  {
    id: "sunset",
    name: "Sunset",
    description: "Warm oranges and pinks",
    colors: {
      color_primary: "#F97316",
      color_secondary: "#FEF3C7",
      color_accent: "#EA580C",
      color_background: "#FFFBEB",
      color_text: "#451A03",
      color_border: "#FDE68A",
      color_card: "#FEF3C7",
      color_text_secondary: "#92400E",
      color_footer: "#451A03",
      color_surface: "#FFF7D6",
      color_heading: "#451A03",
      color_card_text: "#451A03",
      color_nav: "#FFFBEB",
      color_nav_text: "#451A03",
      color_gradient_end: "#EC4899",
      color_hero_overlay: "#451A03",
      color_button_text: "#FFFFFF",
      color_link: "#F97316",
      color_glow: "#F97316",
    },
    preview: { bg: "#FFFBEB", card: "#FEF3C7", primary: "#F97316", accent: "#EA580C" },
  },
  {
    id: "forest",
    name: "Forest",
    description: "Natural greens and earth tones",
    colors: {
      color_primary: "#16A34A",
      color_secondary: "#DCFCE7",
      color_accent: "#22C55E",
      color_background: "#F0FDF4",
      color_text: "#14532D",
      color_border: "#BBF7D0",
      color_card: "#DCFCE7",
      color_text_secondary: "#166534",
      color_footer: "#14532D",
      color_surface: "#E5FAE9",
      color_heading: "#14532D",
      color_card_text: "#14532D",
      color_nav: "#F0FDF4",
      color_nav_text: "#14532D",
      color_gradient_end: "#84CC16",
      color_hero_overlay: "#14532D",
      color_button_text: "#FFFFFF",
      color_link: "#16A34A",
      color_glow: "#22C55E",
    },
    preview: { bg: "#F0FDF4", card: "#DCFCE7", primary: "#16A34A", accent: "#22C55E" },
  },
  {
    id: "midnight",
    name: "Midnight",
    description: "Deep purples and blues",
    colors: {
      color_primary: "#6366F1",
      color_secondary: "#1E1B4B",
      color_accent: "#818CF8",
      color_background: "#0C0A1D",
      color_text: "#E0E7FF",
      color_border: "#3730A3",
      color_card: "#1E1B4B",
      color_text_secondary: "#A5B4FC",
      color_footer: "#020617",
      color_surface: "#1E1B4B",
      color_heading: "#EEF2FF",
      color_card_text: "#C7D2FE",
      color_nav: "#0C0A1D",
      color_nav_text: "#E0E7FF",
      color_gradient_end: "#A855F7",
      color_hero_overlay: "#000000",
      color_button_text: "#FFFFFF",
      color_link: "#818CF8",
      color_glow: "#6366F1",
    },
    preview: { bg: "#0C0A1D", card: "#1E1B4B", primary: "#6366F1", accent: "#818CF8" },
  },
];

export function ThemesEditor({ page, storeApi }: ThemesEditorProps) {
  const applyTheme = (theme: ThemePreset) => {
    storeApi.getState().updatePage(theme.colors);
  };

  const isThemeActive = (theme: ThemePreset) => {
    return page.color_primary === theme.colors.color_primary &&
           page.color_background === theme.colors.color_background;
  };

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold mb-2 flex items-center gap-2">
          <Palette className="h-5 w-5" />
          Color Presets
        </h3>
        <p className="text-sm text-muted-foreground mb-4">
          Choose a preset to instantly apply a cohesive color scheme. Customize individual colors below.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {THEME_PRESETS.map((theme) => {
          const isActive = isThemeActive(theme);
          return (
            <Card
              key={theme.id}
              className={`p-3 cursor-pointer transition-all hover:scale-[1.02] ${
                isActive ? "ring-2 ring-chrome-accent" : ""
              }`}
              onClick={() => { applyTheme(theme); }}
            >
              <div
                className="h-16 rounded-md mb-2 relative overflow-hidden"
                style={{ backgroundColor: theme.preview.bg }}
              >
                <div
                  className="absolute bottom-1 left-1 right-1 h-8 rounded"
                  style={{ backgroundColor: theme.preview.card }}
                />
                <div
                  className="absolute top-2 left-2 w-8 h-3 rounded-full"
                  style={{ backgroundColor: theme.preview.primary }}
                />
                <div
                  className="absolute top-2 right-2 w-6 h-3 rounded-full"
                  style={{ backgroundColor: theme.preview.accent }}
                />
                {isActive && (
                  <div className="absolute top-1 right-1 bg-chrome-accent rounded-full p-0.5">
                    <Check className="h-3 w-3 text-white" />
                  </div>
                )}
              </div>

              <h4 className="font-medium text-sm">{theme.name}</h4>
              <p className="text-xs text-chrome-ink-3 line-clamp-1">
                {theme.description}
              </p>
            </Card>
          );
        })}
      </div>

      <div className="pt-4 border-t border-chrome-line">
        <Button
          variant="outline"
          size="sm"
          className="w-full"
          onClick={() => {
            const lightTheme = THEME_PRESETS.find(t => t.id === "light");
            if (lightTheme) applyTheme(lightTheme);
          }}
        >
          Reset to Default Colors
        </Button>
      </div>
    </div>
  );
}
