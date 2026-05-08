import { useMemo } from "react";
import DOMPurify from "dompurify";

interface HtmlBlockSectionProps {
  title?: string;
  htmlContent?: string;
  alignment?: "none" | "left" | "center" | "right";
}

// Configure DOMPurify to allow safe HTML tags
const ALLOWED_TAGS = [
  'p', 'br', 'strong', 'em', 'b', 'i', 'u', 'a', 'ul', 'ol', 'li',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'pre', 'code',
  'table', 'thead', 'tbody', 'tr', 'th', 'td', 'div', 'span',
  'img', 'hr', 'sub', 'sup', 'mark'
];

const ALLOWED_ATTR = [
  'href', 'target', 'rel', 'src', 'alt', 'title', 'class', 'id',
  'style', 'width', 'height'
];

export const HtmlBlockSection = ({ title, htmlContent, alignment = "center" }: HtmlBlockSectionProps) => {
  // Sanitize HTML content to prevent XSS attacks
  const sanitizedHtml = useMemo(() => {
    if (!htmlContent) return "";
    return DOMPurify.sanitize(htmlContent, {
      ALLOWED_TAGS,
      ALLOWED_ATTR,
      ALLOW_DATA_ATTR: false,
    });
  }, [htmlContent]);

  // "none" = no flex wrapper, content renders as-is
  if (alignment === "none") {
    return (
      <div className="space-y-4">
        {title && <h3 className="text-2xl font-bold">{title}</h3>}
        {sanitizedHtml ? (
          <div
            className="prose prose-lg max-w-none prose-strong:text-inherit prose-em:text-inherit prose-hr:border-current html-block-content"
            dangerouslySetInnerHTML={{ __html: sanitizedHtml }}
          />
        ) : (
          <p className="text-muted-foreground">No HTML content added yet</p>
        )}
      </div>
    );
  }

  const alignmentClass = alignment === "left" ? "justify-start" : alignment === "right" ? "justify-end" : "justify-center";

  return (
    <div className={`flex ${alignmentClass}`}>
      <div className="max-w-4xl space-y-4">
        {title && <h3 className="text-2xl font-bold">{title}</h3>}
        {sanitizedHtml ? (
          <div
            className="prose prose-lg max-w-none prose-strong:text-inherit prose-em:text-inherit prose-hr:border-current html-block-content"
            dangerouslySetInnerHTML={{ __html: sanitizedHtml }}
          />
        ) : (
          <p className="text-muted-foreground">No HTML content added yet</p>
        )}
      </div>
    </div>
  );
};
