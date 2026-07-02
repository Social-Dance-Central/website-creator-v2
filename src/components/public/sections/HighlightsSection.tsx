import { SafeHtml } from "@/components/shared/SafeHtml";
import { getIconComponent } from "@/lib/public/icon-utils";

interface HighlightItem {
  text: string;
  icon?: string;
}

interface HighlightsSectionProps {
  highlights?: unknown[];
  /** Cards in the card-grid row (2/3/4) when rendered inside one; undefined when full-width. */
  cardColumns?: number;
  displayMode?: string;
  alignment?: string;
}

function toHighlightItem(item: unknown): HighlightItem | null {
  if (typeof item !== "object" || item === null) return null;
  const obj = item as Record<string, unknown>;
  if (typeof obj.text !== "string") return null;
  return {
    text: obj.text,
    icon: typeof obj.icon === "string" ? obj.icon : undefined,
  };
}

export default function HighlightsSection({
  highlights = [],
  cardColumns,
  displayMode,
  alignment = "left",
}: HighlightsSectionProps) {
  const items = highlights.map(toHighlightItem).filter((x): x is HighlightItem => x !== null);

  if (!items.length) {
    return <p className="text-muted-foreground">No highlights added yet</p>;
  }

  const safeAlignment = alignment === "center" ? "center" : alignment === "right" ? "right" : "left";

  const useStackedLayout = displayMode === "lines";

  const selfAlignClass =
    safeAlignment === "center"
      ? "self-center"
      : safeAlignment === "right"
        ? "self-end"
        : "self-start";

  if (useStackedLayout) {
    return (
      <div className="flex flex-col space-y-4">
        {items.map((highlight, index) => {
          const IconComponent = getIconComponent(highlight.icon);
          return (
            <div
              key={`${highlight.text}-${String(index)}`}
              className={`flex items-start gap-3 p-4 rounded-lg w-full sm:max-w-2xl ${selfAlignClass}`}
              style={{
                backgroundColor: "color-mix(in srgb, var(--primary) 10%, transparent)",
                borderColor: "color-mix(in srgb, var(--primary) 20%, transparent)",
                borderWidth: "1px",
              }}
            >
              <div
                className="flex-shrink-0 w-10 h-10 rounded-full flex items-center justify-center"
                style={{ backgroundColor: "color-mix(in srgb, var(--primary) 15%, transparent)" }}
              >
                <IconComponent className="h-5 w-5" style={{ color: "var(--primary)" }} />
              </div>
              <SafeHtml
                html={highlight.text}
                mode="permissive"
                className="rich-text prose prose-sm max-w-none prose-strong:text-inherit prose-em:text-inherit prose-hr:border-current min-w-0 break-words [overflow-wrap:anywhere] [&>p]:m-0 [&>ul]:m-0 [&>ul]:pl-4 [&>ol]:m-0 [&>ol]:pl-4 flex-1"
              />
            </div>
          );
        })}
      </div>
    );
  }

  const justifyClass =
    safeAlignment === "center"
      ? "justify-center"
      : safeAlignment === "right"
        ? "justify-end"
        : "justify-start";

  const itemWidthClass =
    cardColumns == null
      ? "w-full md:w-[calc(50%-0.5rem)] lg:w-[calc(33.333%-0.67rem)]"
      : cardColumns >= 4
        ? "w-full md:w-[calc(50%-0.5rem)] lg:w-full"
        : "w-full md:w-[calc(50%-0.5rem)]";

  return (
    <div className={`flex flex-wrap gap-4 ${justifyClass}`}>
      {items.map((highlight, index) => {
        const IconComponent = getIconComponent(highlight.icon);
        return (
          <div
            key={`${highlight.text}-${String(index)}`}
            className={`flex items-start gap-3 p-4 rounded-lg flex-none max-w-full ${itemWidthClass}`}
            style={{
              backgroundColor: "color-mix(in srgb, var(--primary) 10%, transparent)",
              borderColor: "color-mix(in srgb, var(--primary) 20%, transparent)",
              borderWidth: "1px",
            }}
          >
            <IconComponent className="h-5 w-5 flex-shrink-0 mt-1" style={{ color: "var(--primary)" }} />
            <SafeHtml
              html={highlight.text}
              mode="permissive"
              className="rich-text prose prose-sm max-w-none prose-strong:text-inherit prose-em:text-inherit prose-hr:border-current min-w-0 break-words [overflow-wrap:anywhere] [&>p]:m-0"
            />
          </div>
        );
      })}
    </div>
  );
}
