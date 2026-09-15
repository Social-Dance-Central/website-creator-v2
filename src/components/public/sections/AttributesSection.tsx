import { getIconComponent } from "@/lib/public/icon-utils";
import { normalizeUrl, internalPathSlug } from "@/lib/public/url-utils";
import { withAlpha } from "@/lib/colors";
import { usePreviewNav } from "@/components/public/PreviewNavContext";
import type { AttributeItem } from "@/types";

interface AttributesSectionProps {
  /** Normalized by `toAttributeItems` at the SectionRenderer boundary. */
  attributes?: AttributeItem[];
  glowColor?: string;
  alignment?: string;
}

export default function AttributesSection({
  attributes: items = [],
  glowColor,
  alignment = "left",
}: AttributesSectionProps) {
  const previewNavigate = usePreviewNav();

  if (!items.length) {
    return <p className="text-muted-foreground">No attributes added yet</p>;
  }

  const safeAlignment = alignment === "center" ? "center" : alignment === "right" ? "right" : "left";

  const justifyClass =
    safeAlignment === "center"
      ? "justify-center"
      : safeAlignment === "right"
        ? "justify-end"
        : "justify-start";

  const badgeStyle = glowColor
    ? {
        backgroundColor: withAlpha(glowColor, 15),
        borderColor: withAlpha(glowColor, 30),
        color: "var(--muted-foreground)",
      }
    : { color: "var(--muted-foreground)" };

  const hoverBgColor = glowColor ? withAlpha(glowColor, 25) : undefined;

  return (
    <div className={`flex flex-wrap gap-3 ${justifyClass}`}>
      {items.map((attribute, index) => {
        const IconComponent = getIconComponent(attribute.icon);
        const url = attribute.url ? normalizeUrl(attribute.url) : undefined;
        // In the editor preview, internal-page targets switch the preview pane.
        const slug = internalPathSlug(attribute.url);
        const previewIntercept = previewNavigate !== null && slug !== null;
        const badgeContent = (
          <>
            <IconComponent className="h-4 w-4" />
            {attribute.label}
          </>
        );

        if (url) {
          return (
            <a
              key={`${attribute.label}-${String(index)}`}
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className={`inline-flex items-center rounded-md px-4 py-2 text-base font-medium gap-2 hover-lift-effect transition-colors border ${!glowColor ? "bg-accent/15 border-accent/30 hover:bg-accent/25" : ""}`}
              style={badgeStyle}
              onClick={previewIntercept ? (e) => { e.preventDefault(); previewNavigate(slug || null); } : undefined}
              onMouseEnter={hoverBgColor ? (e) => { e.currentTarget.style.backgroundColor = hoverBgColor; } : undefined}
              onMouseLeave={glowColor ? (e) => { e.currentTarget.style.backgroundColor = withAlpha(glowColor, 15); } : undefined}
            >
              {badgeContent}
            </a>
          );
        }

        return (
          <span
            key={`${attribute.label}-${String(index)}`}
            className={`inline-flex items-center rounded-md px-4 py-2 text-base font-medium gap-2 hover-lift-effect border ${!glowColor ? "bg-accent/15 border-accent/30" : ""}`}
            style={badgeStyle}
          >
            {badgeContent}
          </span>
        );
      })}
    </div>
  );
}
