/** Semantic heading level for a section title, selectable per section. */
export type TitleHeadingLevel = "h1" | "h2" | "h3";

/**
 * Maps a section title's heading level to responsive Tailwind text-size classes.
 * The tag alone doesn't drive visual size (Preflight resets heading font-size),
 * so these classes are what make H1 look larger and H3 smaller.
 *
 * - variant "default": full-width renderers (PublicLanding / SectionPagePreview);
 *   base H2 = `text-xl sm:text-2xl md:text-3xl`.
 * - variant "card": CardGridRow, which uses a smaller base scale;
 *   base H2 = `text-lg sm:text-xl md:text-2xl`.
 */
export function getTitleSizeClasses(
  level: TitleHeadingLevel | undefined,
  variant: "default" | "card",
): string {
  const lvl = level ?? "h2";
  if (variant === "card") {
    return {
      h1: "text-xl sm:text-2xl md:text-3xl",
      h2: "text-lg sm:text-xl md:text-2xl",
      h3: "text-base sm:text-lg md:text-xl",
    }[lvl];
  }
  return {
    h1: "text-2xl sm:text-3xl md:text-4xl",
    h2: "text-xl sm:text-2xl md:text-3xl",
    h3: "text-lg sm:text-xl md:text-2xl",
  }[lvl];
}
