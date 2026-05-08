export function toCSS(color: unknown): string {
  if (typeof color !== "string" || !color) return "transparent";
  if (color.startsWith("#")) return color;
  return `hsl(${color})`;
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
  return /^#?[0-9A-Fa-f]{3}([0-9A-Fa-f]{3})?$/.test(color);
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
