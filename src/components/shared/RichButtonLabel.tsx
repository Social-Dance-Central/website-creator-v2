import type { CSSProperties } from "react";
import { SafeHtml } from "@/components/shared/SafeHtml";
import { parseInlineLabel } from "@/lib/public/simple-markdown";

interface RichButtonLabelProps {
  /** Plain-text label; supports inline **bold** / *italic* markdown. */
  label?: string | null;
  className?: string;
  style?: CSSProperties;
}

/**
 * Renders a CTA / button label with inline emphasis (**bold**, *italic*).
 * Renders as a <span> so it stays valid inside <button>/<a> and next to sibling
 * icons. Unlike RichTextContent, it deliberately does NOT parse links or apply
 * block-level rich-text styling — a CTA is already an anchor.
 */
export function RichButtonLabel({ label, className, style }: RichButtonLabelProps) {
  if (!label) return null;
  return (
    <SafeHtml
      as="span"
      mode="strict"
      html={parseInlineLabel(label)}
      className={className}
      style={style}
    />
  );
}
