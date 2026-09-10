/**
 * @file detail-defs.ts
 * @description Static option tables for DetailView's visual pickers (layout,
 * spacing-to-next, full-width inset). Pure data — no hooks, no JSX.
 */
import { Square, Columns2, Columns3, Columns4, LayoutGrid } from "lucide-react";
import type { Section } from "@/types";

// Layout options for the visual picker in the detail view. `bars` drives the
// mini glyph (N bars of the given width) so the option reads at a glance.
export const LAYOUT_DEFS: { value: Section["layout"]; label: string; icon: typeof Square; bars: number[] }[] = [
  { value: "card", label: "Card", icon: Square, bars: [26] },
  { value: "card-half", label: "2 Cards", icon: Columns2, bars: [12, 12] },
  { value: "card-third", label: "3 Cards", icon: Columns3, bars: [8, 8, 8] },
  { value: "card-quarter", label: "4 Cards", icon: Columns4, bars: [6, 6, 6, 6] },
  { value: "full-width", label: "Full", icon: LayoutGrid, bars: [30] },
];

// "Spacing to next section" options for the visual picker (mirrors LAYOUT_DEFS).
// `gap` drives the mini glyph: two stacked bars whose vertical gap grows with the
// spacing, so Minimal reads as flush and Large as a big break.
export const SPACING_DEFS: { value: "minimal" | "default" | "large"; label: string; gap: number }[] = [
  { value: "minimal", label: "Minimal", gap: 0 },
  { value: "default", label: "Default", gap: 4 },
  { value: "large", label: "Large", gap: 9 },
];

// "Side margins" options for full-width sections only (mirrors SPACING_DEFS). `pad`
// drives the mini glyph: a bar that shrinks inward as the inset grows, so None reads
// edge-to-edge and Large reads as pulled off the edges.
export const INSET_DEFS: { value: "none" | "small" | "large"; label: string; pad: number }[] = [
  { value: "none", label: "None", pad: 0 },
  { value: "small", label: "Small", pad: 4 },
  { value: "large", label: "Large", pad: 9 },
];
