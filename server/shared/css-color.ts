/**
 * @file css-color.ts
 * @description `toCssColor`: coerce a stored colour (hex, rgb()/hsl(), a named colour
 * or a legacy bare HSL triplet) into a SAFE CSS colour value, or a fallback. Used by
 * the export (index.html <head>, the wristband profile page) and by the app identity
 * (`app-identity.ts`: manifest and theme colours). Pure and import-free; it ships in
 * exported sites (EXPORT_MANIFEST.sharedRegistryFiles) because the app identity does.
 * Moved verbatim from server/worker/templates/scaffold.ts, which re-exports it.
 */

/** Strict hex color: 3/4/6/8 hex digits after `#`. The one pattern (src/lib/colors.ts reuses it). */
export const HEX_COLOR_PATTERN = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

/** Named CSS color: letters only — this shape already excludes `;{}()`. */
const NAMED_COLOR_PATTERN = /^[a-z]+$/i;

/** Legacy bare HSL triplet like `25 33% 95%`: digits, spaces, `.`, `%` only. */
const HSL_TRIPLET_PATTERN = /^[0-9.\s%]+$/;

/**
 * Interior of a `rgb()/rgba()/hsl()/hsla()` call: digits, separators, and an
 * optional angle unit (`deg`/`turn`/`rad`) only — no other letters, so `url(`,
 * `expression(`, and anything else that could break out of the value are
 * rejected by construction.
 */
const CSS_FUNCTION_INTERIOR_PATTERN = /^[0-9.,%/\s]*(?:deg|turn|rad)?[0-9.,%/\s]*$/i;

/**
 * True when `v` is a safe `rgb()/rgba()/hsl()/hsla()` call: starts with one of
 * those keywords, contains exactly one `(` and one `)` (rules out nested calls
 * like `url(...)`), ends with `)`, and the interior is digits/separators only.
 */
function isSafeCssFunction(v: string): boolean {
  if (!/^(rgb|rgba|hsl|hsla)\(/i.test(v)) return false;
  if (!v.endsWith(")")) return false;
  if ((v.match(/\(/g) ?? []).length !== 1 || (v.match(/\)/g) ?? []).length !== 1) return false;
  const interior = v.slice(v.indexOf("(") + 1, -1);
  return CSS_FUNCTION_INTERIOR_PATTERN.test(interior);
}

/**
 * Coerce a stored background color into a valid, SAFE CSS color. `color_background`
 * is either a ready CSS value (hex `#100e25`, `rgb(...)`, `hsl(...)`, or a named
 * color) or a legacy bare HSL triplet like `25 33% 95%` that needs wrapping.
 *
 * The result is interpolated directly into a `<style>` block via `escapeHtml`,
 * which does NOT escape `; { } ( )` — so this validates the SHAPE of the value
 * (not just its prefix) and falls back to `fallback` for anything that could
 * break out of the declaration (e.g. `"#fff;}body{background:url(evil)}"`).
 */
export function toCssColor(value: string, fallback = "hsl(25 33% 95%)"): string {
  const v = value.trim();
  if (!v) return fallback;
  if (v.includes(";") || v.includes("{") || v.includes("}")) return fallback;
  if (HEX_COLOR_PATTERN.test(v)) return v;
  if (isSafeCssFunction(v)) return v;
  if (NAMED_COLOR_PATTERN.test(v)) return v;
  if (HSL_TRIPLET_PATTERN.test(v)) return `hsl(${v})`;
  return fallback;
}
