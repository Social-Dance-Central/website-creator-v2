import { SDC_DEFAULTS } from "@/lib/public/branding-defaults";
import { COLOR_TOKENS } from "@shared/color-tokens";
import type { EffectiveColors, Page } from "@/types";

type ColorKey = (typeof COLOR_TOKENS)[number]["eff"];

/**
 * Computes effective color values for a page by merging user-defined colors
 * with SDC brand defaults.
 *
 * Each color resolves as: the page's own `color_*` value, else the registry's
 * fallback chain (e.g. heading → text, secondary → accent, link → primary), else
 * the SDC brand default — so untouched pages look unchanged. The token list and
 * its fallbacks live in the shared color-token registry (single source of truth).
 *
 * Note: indexing `SDC_DEFAULTS.colors[t.def]` below is what enforces that every
 * registry `def` names a real default — a typo there fails to compile.
 */
export function useEffectiveColors(page: Partial<Page>): EffectiveColors {
  const p = page as Record<string, string | undefined>;
  const colors = {} as Record<ColorKey, string>;

  for (const t of COLOR_TOKENS) {
    const fb = "fb" in t ? t.fb : undefined;
    const fromPage = p[t.db] ?? fb?.map((k) => p[k]).find((v) => v != null);
    colors[t.eff] = fromPage ?? SDC_DEFAULTS.colors[t.def];
  }

  return {
    ...colors,
    logo: page.logo ?? SDC_DEFAULTS.logo,
    banner: page.banner ?? SDC_DEFAULTS.banner,
    heroImage: page.hero_image ?? SDC_DEFAULTS.banner,
    // Optional — no default; absence means "use the desktop hero image".
    heroImageMobile: page.hero_image_mobile,
  };
}
