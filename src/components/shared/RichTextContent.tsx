import type { CSSProperties, ElementType } from "react";
import { SafeHtml } from "@/components/shared/SafeHtml";
import { richTextContentClass } from "@/components/shared/rich-text-classes";
import { richTextHtml } from "@/lib/public/rich-text";

interface RichTextContentProps {
  /** Stored value — HTML from the RichTextEditor, or legacy markdown / plain text. */
  html?: string | null;
  /**
   * Extra site-specific classes (color, size, alignment, animation, sr-only).
   * Appended after the shared styling so a caller can still override spacing.
   */
  className?: string;
  style?: CSSProperties;
  /** Container element. Defaults to "div". */
  as?: ElementType;
}

/**
 * Canonical renderer for permissive rich-text fields (subtitles, taglines and
 * rich body copy) authored in the shared RichTextEditor (Tiptap). This is the
 * render-side counterpart to that one editor: every call emits the same
 * `.rich-text` class — which restores list markers and preserves typed
 * whitespace / newlines via the rules in src/index.css — plus the shared,
 * theme-aware styling in `richTextContentClass`. Using it everywhere keeps
 * identical content rendering identically across preview, publish and export,
 * instead of drifting between the per-site class strings each field used to
 * carry. Legacy markdown / plain values are upgraded via `richTextHtml`.
 */
export function RichTextContent({ html, className, style, as }: RichTextContentProps) {
  return (
    <SafeHtml
      as={as}
      mode="permissive"
      html={richTextHtml(html)}
      className={`rich-text ${richTextContentClass}${className ? ` ${className}` : ""}`}
      style={style}
    />
  );
}
