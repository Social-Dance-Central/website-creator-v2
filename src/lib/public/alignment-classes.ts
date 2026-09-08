/**
 * @file alignment-classes.ts
 * @description The one text-alignment → Tailwind-class mapping for public section
 * renderers. Extracted verbatim from the byte-identical copies that had drifted into
 * PublicLanding, SectionPage, SectionPagePreview and CardGridRow. Pure string helper,
 * no tokens, no DOM — export-safe (lives under src/lib/public, auto-collected by the
 * export file-collector). Site-token layer only; never import chrome tokens here.
 */

/** Map a section's title/subtitle alignment to its Tailwind text-align class. */
export function getAlignmentClasses(
  alignment?: "left" | "center" | "right",
): string {
  switch (alignment) {
    case "center":
      return "text-center";
    case "right":
      return "text-right";
    default:
      return "text-left";
  }
}
