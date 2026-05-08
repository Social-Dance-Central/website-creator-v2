/**
 * Reserved slugs that cannot be used for pages or sections.
 * These are system routes that have special meaning.
 */
export const RESERVED_SLUGS = ["blog", "edit", "sign-in", "p"] as const;

/**
 * Check if a slug is reserved for system use
 */
export function isReservedSlug(slug: string): boolean {
  if (!slug) return false;
  const normalized = slug.toLowerCase().trim();
  return RESERVED_SLUGS.includes(normalized as typeof RESERVED_SLUGS[number]);
}

/**
 * Generates a URL-safe slug from a string
 */
export function generateSlug(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '') // Remove special characters
    .replace(/\s+/g, '-') // Replace spaces with dashes
    .replace(/-+/g, '-') // Remove consecutive dashes
    .replace(/^-|-$/g, ''); // Remove leading/trailing dashes
}
