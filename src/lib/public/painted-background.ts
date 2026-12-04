/**
 * @file painted-background.ts
 * @description What colour is really painted behind an element on screen. Used to dress
 * things that sit "on" a section in that section's colours: Stripe's payment form
 * (TicketStoreSection) and the themed dropdown's popup (ThemedSelect), which is portalled
 * to the theme root and would otherwise wear the site's card colour (green on a red section).
 *
 * Export-safe: DOM reads only, no React.
 */
import type { CSSProperties } from "react";
import { cssColorToHex } from "@/lib/public/ticket-store";
import { parseRgb } from "@/lib/public/color-contrast";

/**
 * The colour really visible behind `el` on screen, or null when it is an image, a gradient or
 * unknown. Read from what the browser paints there (elementsFromPoint, in stacking order), not
 * from `el`'s ancestors: a section's photo is usually its own absolutely placed layer, so the
 * first solid ancestor is the page's colour UNDER the photo (green under a red photo). A few
 * points across the part of the card inside the window (a point off screen hits nothing); any
 * image among them = null; points where something covers the card are skipped.
 */
export function visibleBackground(el: HTMLElement): string | null {
  if (typeof document.elementsFromPoint !== "function") return null;
  const box = el.getBoundingClientRect();
  const left = Math.max(box.left, 0);
  const top = Math.max(box.top, 0);
  const right = Math.min(box.right, window.innerWidth);
  const bottom = Math.min(box.bottom, window.innerHeight);
  if (right - left < 1 || bottom - top < 1) return null;
  let found: string | null = null;
  for (const [fx, fy] of [[0.5, 0.5], [0.08, 0.15], [0.92, 0.85]] as const) {
    const colour = paintedAt(left + (right - left) * fx, top + (bottom - top) * fy, el);
    if (colour === undefined) continue;
    if (colour === null) return null;
    found ??= colour;
  }
  return found;
}

/**
 * The first solid colour painted at (x, y) UNDER `el`: null for an image, a gradient or nothing;
 * undefined when `el` isn't hit there (something covers it, so its place in the stack is unknown).
 * Whatever is above `el` (a sticky header, a banner, a floating badge) never counts.
 */
function paintedAt(x: number, y: number, el: HTMLElement): string | null | undefined {
  let under = false;
  for (const node of document.elementsFromPoint(x, y)) {
    if (node === el || el.contains(node)) { under = true; continue; }
    if (!under) continue;
    if (node instanceof HTMLImageElement || node instanceof HTMLVideoElement || node instanceof HTMLCanvasElement || node instanceof SVGElement) return null;
    const style = getComputedStyle(node);
    if (style.backgroundImage && style.backgroundImage !== "none") return null;
    if (cssColorToHex(style.backgroundColor || "")) return style.backgroundColor;
  }
  return under ? null : undefined;
}

/** Whether a computed text colour is light (so it sits on a dark surface). Unknown → light. */
function isLightText(css: string): boolean {
  const rgb = parseRgb(cssColorToHex(css) ?? css);
  if (!rgb) return true;
  const [r, g, b] = rgb;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 >= 0.5;
}

/**
 * The surface of a popup that belongs to `el` (a dropdown's list) but is drawn elsewhere (the
 * theme root): `--ts-fg` = the text colour around `el`, `--ts-bg` = the field's look over what is
 * really painted behind `el`. On a solid colour that is the field tint over it (opaque); on a
 * photo or gradient, a see-through scrim the caller frosts with a backdrop blur, so the
 * section's colours show through (never the theme's card colour: green on a red section).
 * Empty when it can't be read (the caller's fallbacks apply).
 */
export function popupSurfaceFor(el: HTMLElement | null): CSSProperties {
  if (!el || typeof getComputedStyle !== "function") return {};
  // The text colour around the field, not the field's own: a field showing its placeholder
  // dims its text (the list's options came out grey).
  const fg = getComputedStyle(el.parentElement ?? el).color;
  if (!fg) return {};
  const behind = visibleBackground(el);
  const bg = behind
    ? `color-mix(in oklab, ${fg} 10%, ${behind})`
    : `color-mix(in oklab, ${fg} 10%, ${isLightText(fg) ? "rgb(0 0 0 / 0.6)" : "rgb(255 255 255 / 0.75)"})`;
  return { "--ts-fg": fg, "--ts-bg": bg } as CSSProperties;
}
