/**
 * Helpers for swapping a background image at mobile widths WITHOUT JavaScript.
 *
 * Public renderers ship verbatim to exported static sites and apply background
 * images via inline `style` (which cannot hold `@media`). To render an optional
 * "mobile image" instead of the main image below 768px with no JS and no
 * flash-of-wrong-image, we keep the desktop image inline and emit a small scoped
 * `<style>` block that overrides `background-image` for that element's unique id
 * selector inside a max-width media query.
 *
 * `<img>`-based layers (hero media card / stacked layout) use a native
 * `<picture>` + `<source media>` instead — this module is only for the CSS
 * `background-image` layers.
 *
 * Export-safe: no store/Supabase imports, so the file-collector ships it.
 */

/**
 * Upper bound of the "mobile" range. Uses 767.98px (not 768px) so it never
 * double-matches the exact boundary with Tailwind's `md` (`min-width: 768px`).
 */
export const MOBILE_MAX = "767.98px";

/**
 * Reject a stored image URL (`z.string()`, not otherwise validated) before it's
 * spliced verbatim into a hand-built `url("…")` or `<style>` block — unlike JSX
 * text, React SSR does not escape this. Any of `)`, `;`, `{`, `}`, or a quote
 * character could break out of the `url("…")` quotes or the enclosing
 * `<style>`/media-query braces, so a URL containing one is rejected outright
 * (returns null) rather than sanitized in place; callers treat null as "no
 * background" instead of risking broken or injected CSS.
 */
export function sanitizeCssUrl(url: string): string | null {
  return /[);{}'"]/.test(url) ? null : url;
}

/**
 * Build the CSS for a scoped `<style>` tag that swaps `background-image` to
 * `mobileImage` below {@link MOBILE_MAX} for the given selector.
 *
 * @param selector    a unique CSS selector for the target element (e.g. `#section-abc`).
 * @param mobileImage the mobile image URL.
 * @param overlayGradient optional leading `linear-gradient(...)` overlay layer,
 *   re-applied ahead of the image so the mobile override matches the desktop
 *   overlay exactly (the `background-image` shorthand stacks overlay + url).
 */
export function responsiveBgMediaCss(
  selector: string,
  mobileImage: string,
  overlayGradient?: string,
): string {
  const safeImage = sanitizeCssUrl(mobileImage);
  if (!safeImage) return ""; // unsafe URL → no mobile background override at all
  const layers = `${overlayGradient ? `${overlayGradient}, ` : ""}url("${safeImage}")`;
  return `@media (max-width: ${MOBILE_MAX}){${selector}{background-image:${layers} !important;}}`;
}

/**
 * The black overlay `linear-gradient(...)` layer that `getBackgroundStyle` stacks
 * ahead of an image background, for a given 0–100 overlay-darkness value. Mirrors
 * that helper exactly so a mobile override matches the desktop overlay.
 */
export function blackOverlayGradient(overlayOpacity: number): string {
  const alpha = String(overlayOpacity / 100);
  return `linear-gradient(rgba(0, 0, 0, ${alpha}), rgba(0, 0, 0, ${alpha}))`;
}
