/**
 * @file hero-scroll-icons.ts
 * @description Registry of selectable hero scroll-indicator icons. Kept in a
 * standalone module (not the component file) so both the public renderer
 * (`HeroScrollIndicator`) and the editors can import the type/list/map without
 * tripping react-refresh's "only export components" rule.
 */

import {
  ArrowDown,
  ArrowDownCircle,
  ChevronDown,
  ChevronsDown,
  Mouse,
  type LucideIcon,
} from "lucide-react";

/** Selectable scroll-indicator icon styles. */
export type HeroScrollIcon = "chevron" | "chevrons" | "arrow" | "mouse" | "circle";

/** Maps each icon style to its lucide component. Partial so an unexpected
 *  persisted value falls back to the default chevron at the lookup site. */
export const HERO_SCROLL_ICON_MAP: Partial<Record<HeroScrollIcon, LucideIcon>> = {
  chevron: ChevronDown,
  chevrons: ChevronsDown,
  arrow: ArrowDown,
  mouse: Mouse,
  circle: ArrowDownCircle,
};

/** Editor-facing list of icon choices (value + human label). */
export const HERO_SCROLL_ICONS: { value: HeroScrollIcon; label: string }[] = [
  { value: "chevron", label: "Chevron" },
  { value: "chevrons", label: "Double chevron" },
  { value: "arrow", label: "Down arrow" },
  { value: "mouse", label: "Mouse" },
  { value: "circle", label: "Circle arrow" },
];
