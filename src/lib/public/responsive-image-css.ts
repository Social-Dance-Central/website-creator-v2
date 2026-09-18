/**
 * Shared constant for the "mobile" breakpoint used by the `<img>`-based
 * responsive background layers (hero media card / stacked layout), which swap a
 * mobile image via a native `<picture>` + `<source media>`.
 *
 * Export-safe: no store/Supabase imports, so the file-collector ships it.
 */

/**
 * Upper bound of the "mobile" range. Uses 767.98px (not 768px) so it never
 * double-matches the exact boundary with Tailwind's `md` (`min-width: 768px`).
 */
export const MOBILE_MAX = "767.98px";
