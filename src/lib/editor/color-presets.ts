/**
 * @file color-presets.ts
 * @description The page-wide colour presets ("Colour presets" in Branding) — the
 * canonical palette set + the full list of colour keys a preset writes. Moved out
 * of the (now-deleted) ThemesEditor component so it lives as plain data; the live
 * preset UI is inline in DesignPanel.tsx.
 */

export interface PresetColors {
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

export interface ColorPreset {
  id: string;
  name: string;
  description: string;
  colors: PresetColors;
  preview: {
    bg: string;
    card: string;
    primary: string;
    accent: string;
  };
}

export const COLOR_PRESETS: ColorPreset[] = [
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
      // Was #2DD4BF: light teal on the light teal card read at 1.7:1 (owner 2026-12-02). teal-700.
      color_text_secondary: "#0F766E",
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
  {
    id: "neon",
    name: "Neon Night",
    description: "Dark sci-fi with neon accents (app mode)",
    colors: {
      color_primary: "#FF6A29",
      color_secondary: "#1B2140",
      color_accent: "#00E1FF",
      color_background: "#080B17",
      color_text: "#E6EAF5",
      color_border: "#262C48",
      color_card: "#111527",
      color_text_secondary: "#AAB3C8",
      color_footer: "#05070F",
      color_surface: "#111527",
      color_heading: "#FFFFFF",
      color_card_text: "#E6EAF5",
      color_nav: "#080B17",
      color_nav_text: "#FFFFFF",
      color_gradient_end: "#A558B7",
      color_hero_overlay: "#080B17",
      color_button_text: "#080B17",
      color_link: "#00E1FF",
      color_glow: "#00E1FF",
    },
    preview: { bg: "#080B17", card: "#111527", primary: "#FF6A29", accent: "#00E1FF" },
  },
];

export const PRESET_COLOR_KEYS: (keyof PresetColors)[] = [
  "color_primary", "color_secondary", "color_accent", "color_background", "color_text",
  "color_border", "color_card", "color_text_secondary", "color_footer", "color_surface",
  "color_heading", "color_card_text", "color_nav", "color_nav_text", "color_gradient_end",
  "color_hero_overlay", "color_button_text", "color_link", "color_glow",
];

/**
 * The 19-swatch flat palette shown in the inline color pickers. Single source for
 * `ColorPickerPopover`'s default `presetColors` and `RichTextEditor`'s text-colour
 * grid (both previously held a byte-identical private copy).
 */
export const SWATCH_PRESET_COLORS = [
  "#000000", "#374151", "#6B7280", "#9CA3AF",
  "#EF4444", "#F97316", "#F59E0B", "#EAB308",
  "#22C55E", "#10B981", "#14B8A6", "#06B6D4",
  "#3B82F6", "#6366F1", "#8B5CF6", "#A855F7",
  "#EC4899", "#F43F5E", "#FFFFFF",
];

/**
 * Default gradient endpoints offered when a section/card background is switched to
 * "gradient" before any colour is chosen. Shared by `SectionBackgroundEditor` and
 * `CardBackgroundEditor` (kept lowercase to match the original default-prop values).
 */
export const EDITOR_GRADIENT_DEFAULTS = { start: "#3b82f6", end: "#ec4899" } as const;
