/**
 * @file google-fonts.ts
 * @description Single source for the brand Google Fonts stylesheet URL. Used by
 * useThemeFonts (published site, injected into <head>) and by the editor preview
 * (a <link> inside the preview iframe), so the preview loads exactly the fonts the
 * published site loads. Export-safe: pure, no React.
 */

/** Families the editor's own document already loads (index.html) — never re-requested. */
const PRELOADED = { heading: "Outfit", body: "Inter" } as const;

/**
 * Keep only characters a Google Fonts family name can contain, so a free-typed
 * font name can never inject into the stylesheet URL or a CSS font-family value.
 */
export function sanitizeFontFamily(name: string): string {
  return name.replace(/[^A-Za-z0-9 -]/g, "").replace(/\s+/g, " ").trim();
}

/** The theme families that need a Google Fonts request (deduped, defaults skipped). */
export function themeFontsToLoad(fontHeading?: string, fontBody?: string): string[] {
  const fonts: string[] = [];
  const heading = fontHeading ? sanitizeFontFamily(fontHeading) : "";
  const body = fontBody ? sanitizeFontFamily(fontBody) : "";
  if (heading && heading !== PRELOADED.heading) fonts.push(heading);
  if (body && body !== PRELOADED.body && body !== heading) fonts.push(body);
  return Array.from(new Set(fonts));
}

/** css2 stylesheet URL for the given families, or null when there is nothing to load. */
export function googleFontsHref(fonts: string[]): string | null {
  if (fonts.length === 0) return null;
  const families = fonts
    .map((font) => `family=${font.replace(/\s+/g, "+")}:wght@400;500;600;700`)
    .join("&");
  return `https://fonts.googleapis.com/css2?${families}&display=swap`;
}
