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
  /**
   * Reveal the labels one-by-one (staggered) instead of all at once. Each item
   * gets the `animate-fade-in-up` entrance plus an incremental `animation-delay`,
   * so when the enclosing `.scroll-reveal` section scrolls into view the labels
   * cascade in. The reduced-motion and SPA `reveal-instant` CSS rules both reset
   * `animation-delay` to 0 (via the `animation` shorthand `!important`), so the
   * stagger self-disables for reduced-motion users and on page switches.
   */
  revealStagger?: boolean;
}

/** Delay between consecutive labels when `revealStagger` is on (ms). */
const STAGGER_STEP_MS = 120;

export default function AttributesSection({
  attributes: items = [],
  glowColor,
  alignment = "left",
  revealStagger = false,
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
        // One-by-one reveal: carry the entrance animation + an incremental delay so
        // the labels cascade when the section scrolls into view. Merged onto the
        // badge style; reduced-motion / reveal-instant CSS collapse the delay to 0.
        const revealClass = revealStagger ? " animate-fade-in-up" : "";
        const itemStyle = revealStagger
          ? { ...badgeStyle, animationDelay: `${String(index * STAGGER_STEP_MS)}ms` }
          : badgeStyle;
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
              className={`inline-flex items-center rounded-md px-4 py-2 text-base font-medium gap-2 hover-lift-effect transition-colors border ${!glowColor ? "bg-accent/15 border-accent/30 hover:bg-accent/25" : ""}${revealClass}`}
              style={itemStyle}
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
            className={`inline-flex items-center rounded-md px-4 py-2 text-base font-medium gap-2 hover-lift-effect border ${!glowColor ? "bg-accent/15 border-accent/30" : ""}${revealClass}`}
            style={itemStyle}
          >
            {badgeContent}
          </span>
        );
      })}
    </div>
  );
}
