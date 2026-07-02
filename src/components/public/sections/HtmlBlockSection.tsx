import { SafeHtml } from "@/components/shared/SafeHtml";

interface HtmlBlockSectionProps {
  title?: string;
  htmlContent?: string;
  alignment?: string;
  isFullWidth?: boolean;
}

export default function HtmlBlockSection({
  title,
  htmlContent,
  alignment = "center",
  isFullWidth = false,
}: HtmlBlockSectionProps) {
  if (alignment === "none" || isFullWidth) {
    return (
      <div className="space-y-4">
        {title && <h3 className="text-2xl font-bold">{title}</h3>}
        {htmlContent ? (
          <SafeHtml
            html={htmlContent}
            mode="embed"
            className="rich-text prose prose-lg max-w-none prose-strong:text-inherit prose-em:text-inherit prose-hr:border-current html-block-content"
          />
        ) : (
          <p className="text-muted-foreground">No HTML content added yet</p>
        )}
      </div>
    );
  }

  const alignmentClass =
    alignment === "left"
      ? "justify-start"
      : alignment === "right"
        ? "justify-end"
        : "justify-center";

  return (
    <div className={`flex ${alignmentClass}`}>
      <div className="max-w-4xl space-y-4">
        {title && <h3 className="text-2xl font-bold">{title}</h3>}
        {htmlContent ? (
          <SafeHtml
            html={htmlContent}
            mode="embed"
            className="rich-text prose prose-lg max-w-none prose-strong:text-inherit prose-em:text-inherit prose-hr:border-current html-block-content"
          />
        ) : (
          <p className="text-muted-foreground">No HTML content added yet</p>
        )}
      </div>
    </div>
  );
}
