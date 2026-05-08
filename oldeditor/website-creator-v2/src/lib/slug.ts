export const RESERVED_SLUGS = ["blog", "edit", "sign-in", "p"] as const;

export function isReservedSlug(slug: string): boolean {
  if (!slug) return false;
  const normalized = slug.toLowerCase().trim();
  return (RESERVED_SLUGS as readonly string[]).includes(normalized);
}

export function generateSlug(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}
