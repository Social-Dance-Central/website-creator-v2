/**
 * Color utility functions for handling HSL and HEX color formats.
 * The platform stores colors in both formats, and these utilities
 * ensure proper conversion and CSS output.
 */

/**
 * Converts a color value to a valid CSS color string.
 * 
 * @param color - The color value, either HEX (e.g., "#279b3e") or HSL (e.g., "222 47% 50%")
 * @returns A valid CSS color string. HEX colors are returned as-is, HSL values are wrapped with hsl()
 * 
 * @example
 * toCSS("#3B82F6") // Returns "#3B82F6"
 * toCSS("222 47% 50%") // Returns "hsl(222 47% 50%)"
 * toCSS(undefined) // Returns "transparent"
 */
export function toCSS(color: unknown): string {
  if (typeof color !== "string" || !color) return "transparent";

  // If it starts with #, it's already a valid HEX color
  if (color.startsWith("#")) {
    return color;
  }

  // Otherwise, assume it's HSL values and wrap it
  return `hsl(${color})`;
}

/**
 * Converts an HSL string to a HEX color code.
 * Used primarily for color picker compatibility which requires HEX format.
 * 
 * @param hsl - HSL string in format "h s% l%" (e.g., "222 47% 50%")
 * @returns HEX color string (e.g., "#3B82F6")
 * 
 * @example
 * hslToHex("222 47% 50%") // Returns "#3B82F6"
 * hslToHex("0 0% 100%") // Returns "#ffffff"
 */
export function hslToHex(hsl: string): string {
  const [h, s, l] = hsl.split(' ').map((v, i) => {
    if (i === 0) return parseFloat(v);
    return parseFloat(v.replace('%', '')) / 100;
  });
  
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const color = l - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
    return Math.round(255 * color).toString(16).padStart(2, '0');
  };
  
  return `#${f(0)}${f(8)}${f(4)}`;
}

/**
 * Converts a HEX color to HSL values string format.
 * Used for setting CSS custom properties that Tailwind expects.
 * 
 * @param hex - HEX color string (e.g., "#3B82F6")
 * @returns HSL values string without hsl() wrapper (e.g., "217 91% 60%")
 */
export function hexToHSLValues(hex: string): string {
  // Remove # if present
  hex = hex.replace('#', '');
  
  // Parse RGB values
  const r = parseInt(hex.substring(0, 2), 16) / 255;
  const g = parseInt(hex.substring(2, 4), 16) / 255;
  const b = parseInt(hex.substring(4, 6), 16) / 255;
  
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;
  
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    
    switch (max) {
      case r:
        h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
        break;
      case g:
        h = ((b - r) / d + 2) / 6;
        break;
      case b:
        h = ((r - g) / d + 4) / 6;
        break;
    }
  }
  
  return `${Math.round(h * 360)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%`;
}

/**
 * Check if a color string is a hex color.
 *
 * @param color - The color string to check
 * @returns true if the string is a valid hex color
 */
export function isHexColor(color: string): boolean {
  return /^#?[0-9A-Fa-f]{3}([0-9A-Fa-f]{3})?$/.test(color);
}

/**
 * Get effective color with fallback, converting hex to HSL if needed.
 * Normalizes colors to HSL format for consistent CSS variable usage.
 *
 * @param value - The color value (hex or HSL)
 * @param fallback - Fallback HSL value if value is undefined
 * @returns HSL values string
 */
export function normalizeToHSL(value: string | undefined, fallback: string): string {
  if (!value) return fallback;
  if (isHexColor(value)) return hexToHSLValues(value);
  return value;
}

/**
 * Converts any color format (HEX or HSL) to HSL values string.
 * Used for setting CSS custom properties.
 * 
 * @param color - Color in HEX (#3B82F6) or HSL (222 47% 50%) format
 * @returns HSL values string (e.g., "222 47% 50%")
 */
export function toHSLValues(color: string | undefined): string | undefined {
  if (!color) return undefined;
  
  // If it's already HSL values (no # prefix), return as-is
  if (!color.startsWith('#')) {
    return color;
  }
  
  // Convert HEX to HSL values
  return hexToHSLValues(color);
}
