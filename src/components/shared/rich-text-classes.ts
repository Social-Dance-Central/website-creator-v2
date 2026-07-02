/**
 * Tailwind classes for rendering RichTextEditor (Tiptap) HTML on public pages —
 * links, headings, lists, blockquotes, rules and images — driven by the page's
 * theme CSS vars (`--link-color`, `--heading-color`, `--border-color`). Mirrors
 * the styling the About section applies to its rich content so subtitles and
 * taglines format the same way. Body text color is left to inherit from the
 * host element (so a subtitle_color / tagline color still wins).
 */
export const richTextContentClass =
  "[&_a]:text-[color:var(--link-color)] [&_a]:underline [&_a]:break-words " +
  "[&_h1]:text-2xl [&_h1]:sm:text-3xl [&_h1]:font-bold [&_h1]:mb-4 [&_h1]:text-[color:var(--heading-color)] " +
  "[&_h2]:text-xl [&_h2]:sm:text-2xl [&_h2]:font-semibold [&_h2]:mb-3 [&_h2]:text-[color:var(--heading-color)] " +
  "[&_h3]:text-lg [&_h3]:sm:text-xl [&_h3]:font-medium [&_h3]:mb-2 [&_h3]:text-[color:var(--heading-color)] " +
  "[&_p]:mb-2 [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:mb-2 [&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:mb-2 [&_li]:mb-1 " +
  // Depth-varied markers so nested lists read as a hierarchy, matching the
  // `.rich-text` editor rules (higher-specificity descendant selectors win).
  "[&_ul_ul]:list-[circle] [&_ul_ul_ul]:list-[square] [&_ol_ol]:list-[lower-alpha] [&_ol_ol_ol]:list-[lower-roman] " +
  "[&_li_p]:mb-0 [&_li_ul]:mb-0 [&_li_ol]:mb-0 " +
  "[&_blockquote]:border-l-4 [&_blockquote]:pl-4 [&_blockquote]:italic [&_blockquote]:my-4 " +
  "[&_hr]:my-6 [&_hr]:border-[color:var(--border-color)] " +
  "[&_img]:max-w-full [&_img]:h-auto [&_img]:rounded-lg [&_img]:inline [&_img]:align-middle " +
  "[&>*:last-child]:mb-0 break-words";
