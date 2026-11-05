/**
 * @file slug.ts
 * @description Single source of truth for page-route (slug) rules. The database
 * trigger `validate_page_navigation` (newest migration defining it under
 * supabase/migrations/) enforces the SAME rules at commit; a parity test greps the
 * migration for `PAGE_SLUG_PATTERN`, `RESERVED_SLUGS` and `MAX_PAGE_DEPTH` so the
 * two sides cannot drift. Rationale for every rule: docs/page-routing-rules.md.
 */

/**
 * Single-segment URL slugs the app/server routes own; a page may never use them.
 * `manage` is the wristband scanner screen: react-router ranks it above `/:slug`, so a
 * page with that URL would prerender as the page but hydrate as the scanner.
 */
export const RESERVED_SLUGS = ["api", "assets", "media", "edit", "sign-in", "auth", "p", "manage"] as const;

/**
 * A valid page slug: lowercase ASCII letters/digits, single hyphens between
 * groups, no leading/trailing hyphen. Mirrors the trigger's `!~` regex verbatim.
 */
// eslint-disable-next-line security/detect-unsafe-regex -- linear: every repeat starts with a literal "-", so there is no ambiguous split; kept verbatim to match the SQL.
export const PAGE_SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Maximum nesting depth of page nodes (levels); the trigger raises at `depth > 4`. */
export const MAX_PAGE_DEPTH = 5;

export function isReservedSlug(slug: string): boolean {
  if (!slug) return false;
  const normalized = slug.toLowerCase().trim();
  return (RESERVED_SLUGS as readonly string[]).includes(normalized);
}

/** True when `slug` matches the format AND is not reserved. Empty is NOT valid here;
 *  callers decide whether "no slug" is acceptable (it is for a draft page). */
export function isValidPageSlug(slug: string): boolean {
  return PAGE_SLUG_PATTERN.test(slug) && !isReservedSlug(slug);
}

/**
 * Best-effort conversion of free text into a valid slug: strips accents, lowercases,
 * turns every run of non-alphanumerics into a single hyphen and trims hyphens. May
 * return "" (e.g. for text with no Latin letters or digits). Never applied silently
 * to stored data — only to what the user is typing (on blur) and to new-page defaults.
 */
export function normalizePageSlug(input: string): string {
  return normalizePageSlugWhileTyping(input).replace(/-+$/, "");
}

/**
 * `normalizePageSlug` for a slug that is still being typed: the same folding (accents
 * stripped so "café" is "cafe", separators collapsed, no leading hyphen) but a single
 * trailing hyphen is kept, so the user can type "my-" on the way to "my-page".
 */
export function normalizePageSlugWhileTyping(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+/, "");
}

/**
 * ASCII, file-name-safe slug for generated downloads (schedule PNGs/posters): `normalizePageSlug`
 * (accents stripped, so "Café" is "cafe"), or `fallback` when nothing usable is left.
 */
export function slugifyAscii(text: string, fallback: string): string {
  return normalizePageSlug(text) || fallback;
}

/** Wording shared by the slug inputs, the pre-save guard and (in spirit) the DB trigger. */
export const PAGE_SLUG_FORMAT_HINT = 'Use lowercase letters, numbers and single hyphens (e.g. "about-us")';

/**
 * Validation message for a slug, or null when it is acceptable. An EMPTY slug is
 * acceptable (a page without a URL is a draft that renders nowhere) — use
 * `getPageSlugHint` for the neutral "needs a URL" nudge. `otherSlugs` are the slugs
 * of every OTHER route-owning section on the page (exact-match uniqueness).
 */
export function getPageSlugError(slug: string, otherSlugs: readonly string[] = []): string | null {
  if (!slug) return null;
  if (isReservedSlug(slug)) return `"/${slug}" is reserved for system use`;
  if (!PAGE_SLUG_PATTERN.test(slug)) return PAGE_SLUG_FORMAT_HINT;
  if (otherSlugs.includes(slug)) return `"/${slug}" is already used by another page`;
  return null;
}

/** Non-blocking nudge shown when a page has no URL yet. */
export function getPageSlugHint(slug: string): string | null {
  return slug ? null : "No URL yet — this page isn't reachable until you give it one";
}
