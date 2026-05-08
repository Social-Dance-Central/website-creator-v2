import { getIconComponent } from "@/lib/public/iconUtils";

interface Highlight {
  text: string;
  icon?: string;
}

interface HighlightsSectionProps {
  highlights?: Highlight[];
  isHalfWidth?: boolean;
  displayMode?: "grid" | "lines";
  alignment?: "left" | "center" | "right";
}

export const HighlightsSection = ({ 
  highlights = [], 
  isHalfWidth = false,
  displayMode = "grid",
  alignment = "left"
}: HighlightsSectionProps) => {
  if (!highlights.length) {
    return <p className="text-muted-foreground">No highlights added yet</p>;
  }

  // Use lines layout only if explicitly set (respect user's display mode choice)
  const useStackedLayout = displayMode === "lines";

  // Self-alignment classes for individual items in lines layout
  const selfAlignClasses = {
    left: "self-start",
    center: "self-center",
    right: "self-end"
  };

  // Stacked vertical "lines" layout with boxes
  if (useStackedLayout) {
    return (
      <div className="flex flex-col space-y-4">
        {highlights.map((highlight, index) => {
          const IconComponent = getIconComponent(highlight.icon);
          return (
            <div
              key={index}
              className={`flex items-start gap-3 p-4 rounded-lg w-full sm:max-w-2xl ${selfAlignClasses[alignment]}`}
              style={{ 
                backgroundColor: 'color-mix(in srgb, var(--color-primary) 10%, transparent)',
                borderColor: 'color-mix(in srgb, var(--color-primary) 20%, transparent)',
                borderWidth: '1px'
              }}
            >
              <div 
                className="flex-shrink-0 w-10 h-10 rounded-full flex items-center justify-center"
                style={{ backgroundColor: 'color-mix(in srgb, var(--color-primary) 15%, transparent)' }}
              >
                <IconComponent 
                  className="h-5 w-5" 
                  style={{ color: 'var(--color-primary)' }} 
                />
              </div>
              <div 
                className="prose prose-sm max-w-none prose-strong:text-inherit prose-em:text-inherit prose-hr:border-current min-w-0 break-words [overflow-wrap:anywhere] [&>p]:m-0 [&>ul]:m-0 [&>ul]:pl-4 [&>ol]:m-0 [&>ol]:pl-4 flex-1"
                dangerouslySetInnerHTML={{ __html: highlight.text }}
              />
            </div>
          );
        })}
      </div>
    );
  }

  // Justify classes for flexbox container alignment
  const justifyClasses = {
    left: "justify-start",
    center: "justify-center",
    right: "justify-end"
  };

  // Responsive width classes - 2 columns max for half-width, 3 for full
  const itemWidthClass = isHalfWidth
    ? "w-full md:w-[calc(50%-0.5rem)]"
    : "w-full md:w-[calc(50%-0.5rem)] lg:w-[calc(33.333%-0.67rem)]";

  // Flexbox layout for proper alignment behavior
  return (
    <div className={`flex flex-wrap gap-4 ${justifyClasses[alignment]}`}>
      {highlights.map((highlight, index) => {
        const IconComponent = getIconComponent(highlight.icon);
        return (
          <div
            key={index}
            className={`flex items-start gap-3 p-4 rounded-lg flex-none max-w-full ${itemWidthClass}`}
            style={{ 
              backgroundColor: 'color-mix(in srgb, var(--color-primary) 10%, transparent)',
              borderColor: 'color-mix(in srgb, var(--color-primary) 20%, transparent)',
              borderWidth: '1px'
            }}
          >
            <IconComponent 
              className="h-5 w-5 flex-shrink-0 mt-1" 
              style={{ color: 'var(--color-primary)' }}
            />
            <div 
              className="prose prose-sm max-w-none prose-strong:text-inherit prose-em:text-inherit prose-hr:border-current min-w-0 break-words [overflow-wrap:anywhere] [&>p]:m-0"
              dangerouslySetInnerHTML={{ __html: highlight.text }}
            />
          </div>
        );
      })}
    </div>
  );
};
