/**
 * @file colors.ts
 * @description Shared color helpers for the editor and public renderers: `toCSS`
 * (token/hex/HSL string → a CSS color; the ~26-importer hub), `hslToHex`/HSL↔hex
 * conversions, and hex sanitization. Route inline color handling through here (and
 * the `ColorField` control for the UI) rather than re-implementing hex/HSL parsing.
 */

import { toCssColor } from "@shared/css-color";

/**
 * Coerce a stored color into a CSS value: `toCssColor` (server/shared/css-color.ts, the ONE
 * sanitiser, also used by the export's `<style>` and the app identity) with "transparent" as
 * the fallback, so a value that renders correctly in the pre-hydration export `<style>`
 * survives client hydration instead of reverting to the default (L-3). Accepts `#hex`, a safe
 * `rgb()/rgba()/hsl()/hsla()` call or a named color unchanged; a legacy bare HSL triplet
 * ("25 33% 95%") is wrapped in `hsl(...)`. Anything else, including an empty or non-string
 * value, is "transparent" rather than an invalid CSS value.
 */
export function toCSS(color: unknown): string {
  return typeof color === "string" && color ? toCssColor(color, "transparent") : "transparent";
}

export function hslToHex(hsl: string): string {
  const parts = hsl.split(" ");
  const h = parseFloat(parts[0] ?? "0");
  const s = parseFloat((parts[1] ?? "0%").replace("%", "")) / 100;
  const l = parseFloat((parts[2] ?? "0%").replace("%", "")) / 100;

  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const color = l - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
    return Math.round(255 * color).toString(16).padStart(2, "0");
  };

  return `#${f(0)}${f(8)}${f(4)}`;
}

export function hexToHSLValues(hex: string): string {
  const cleaned = hex.replace("#", "");
  const r = parseInt(cleaned.substring(0, 2), 16) / 255;
  const g = parseInt(cleaned.substring(2, 4), 16) / 255;
  const b = parseInt(cleaned.substring(4, 6), 16) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = ((g - b) / d + (g < b ? 6 : 0)) / 6; break;
      case g: h = ((b - r) / d + 2) / 6; break;
      case b: h = ((r - g) / d + 4) / 6; break;
    }
  }

  return `${String(Math.round(h * 360))} ${String(Math.round(s * 100))}% ${String(Math.round(l * 100))}%`;
}

export function isHexColor(color: string): boolean {
  // Bounded, unambiguous pattern (3 or 6 fixed hex chars) — no nested quantifier,
  // so it is linear-time; the detect-unsafe-regex heuristic is a false positive.
  // eslint-disable-next-line security/detect-unsafe-regex -- fixed-length alternation, not ReDoS-prone
  return /^#?[0-9A-Fa-f]{3}([0-9A-Fa-f]{3})?$/.test(color);
}

/**
 * Normalize any color-ish string to a valid lowercase `#rrggbb`, or null when it
 * can't be represented as one. Expands `#rgb` → `#rrggbb`. A native
 * `<input type="color">` renders black for anything that isn't a valid 6-digit
 * hex, so feed it the result of this (with a fallback) rather than a raw value.
 */
export function sanitizeHex(input: string | undefined | null): string | null {
  if (!input) return null;
  const raw = /^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(input.trim())?.[1];
  if (!raw) return null;
  const h =
    raw.length === 3
      ? raw.split("").map((c) => c + c).join("")
      : raw;
  return `#${h.toLowerCase()}`;
}

export function normalizeToHSL(value: string | undefined, fallback: string): string {
  if (!value) return fallback;
  if (isHexColor(value)) return hexToHSLValues(value);
  return value;
}

export function toHSLValues(color: string | undefined): string | undefined {
  if (!color) return undefined;
  if (!color.startsWith("#")) return color;
  return hexToHSLValues(color);
}

/**
 * Blend `color` toward transparent, expressed as a `color-mix()` call. Replaces
 * the old hex-alpha-suffix idiom (`${toCSS(color)}f0`), which only produces
 * valid CSS when `toCSS` happens to return a 6/8-digit hex — it silently broke
 * on SDC's bare HSL-triplet brand defaults (`toCSS("0 0% 100%")` → `"hsl(0 0%
 * 100%)"`, and appending a hex suffix to that yields invalid CSS, which the
 * browser drops, losing the fill entirely). `color-mix()` accepts any valid
 * CSS color — hex, `hsl()`, `rgb()`, named — so this works unconditionally.
 */
export function withAlpha(color: string, alphaPercent: number): string {
  return `color-mix(in srgb, ${toCSS(color)} ${alphaPercent.toString()}%, transparent)`;
}
