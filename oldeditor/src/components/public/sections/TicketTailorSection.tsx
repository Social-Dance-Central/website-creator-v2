import { useEffect, useRef, useState } from "react";

interface TicketTailorSectionProps {
  ticketTailorShortcode?: string;
  alignment?: "none" | "left" | "center" | "right";
}

interface ParsedTicketTailor {
  url: string | null;
  attrs: Record<string, string>;
}

const TICKETTAILOR_URL_PATTERN = /^https:\/\/(www\.)?tickettailor\.com\//;
const ALPHANUMERIC_HYPHEN = /^[a-zA-Z0-9-]+$/;
const ALPHANUMERIC_HYPHEN_UNDERSCORE = /^[a-zA-Z0-9_-]+$/;
const HEX_COLOR = /^#?[0-9a-fA-F]{3,8}$/;

/**
 * Validate an attribute value based on its key.
 * Returns true if the value is acceptable.
 */
function isValidAttrValue(key: string, value: string): boolean {
  switch (key) {
    case "minimal":
    case "show_logo":
      return value === "true" || value === "false";
    case "bg_fill":
      return HEX_COLOR.test(value);
    case "ref":
    case "inherit_ref_from_url_param":
      return ALPHANUMERIC_HYPHEN_UNDERSCORE.test(value);
    default:
      return true;
  }
}

/**
 * Parse TicketTailor input to extract the widget URL and inline attributes
 * Supports:
 * 1. url='...' attribute in shortcode: [tt-event url='https://...' minimal='true']
 * 2. data-url='...' in pasted HTML: <script data-url="https://..." data-inline-minimal="true">
 * 3. Legacy id/organizer format: [tt-event id="xxx" organizer="yyy"]
 */
export function parseTicketTailorInput(input: string): ParsedTicketTailor {
  const attrs: Record<string, string> = {};

  // Extract inline attributes from shortcode (minimal, show_logo, bg_fill, etc.)
  const attrPatterns = [
    { key: "minimal", pattern: /minimal=["']?([^"'\s\]]+)["']?/ },
    { key: "show_logo", pattern: /show_logo=["']?([^"'\s\]]+)["']?/ },
    { key: "bg_fill", pattern: /bg_fill=["']?([^"'\s\]]+)["']?/ },
    { key: "inherit_ref_from_url_param", pattern: /inherit_ref_from_url_param=["']?([^"'\s\]]+)["']?/ },
    { key: "ref", pattern: /\bref=["']?([^"'\s\]]+)["']?/ },
  ];

  attrPatterns.forEach(({ key, pattern }) => {
    const match = input.match(pattern);
    if (match) {
      attrs[key] = match[1];
    }
  });

  // Also extract data-inline-* attributes from pasted HTML
  const dataInlinePattern = /data-inline-([a-z-]+)=["']([^"']+)["']/g;
  let dataMatch;
  while ((dataMatch = dataInlinePattern.exec(input)) !== null) {
    const key = dataMatch[1].replace(/-/g, "_");
    attrs[key] = dataMatch[2];
  }

  // 1. Check for url= attribute in shortcode
  const urlAttrMatch = input.match(/url=["']([^"']+)["']/);
  if (urlAttrMatch) {
    const url = urlAttrMatch[1];
    if (!TICKETTAILOR_URL_PATTERN.test(url)) {
      return { url: null, attrs };
    }
    return { url, attrs };
  }

  // 2. Check for data-url in pasted HTML
  const dataUrlMatch = input.match(/data-url=["']([^"']+)["']/);
  if (dataUrlMatch) {
    const url = dataUrlMatch[1];
    if (!TICKETTAILOR_URL_PATTERN.test(url)) {
      return { url: null, attrs };
    }
    return { url, attrs };
  }

  // 3. Legacy: Check for id/organizer format (backward compatibility)
  const idMatch = input.match(/id=["']?([^"'\s\]]+)["']?/);
  if (idMatch) {
    const orgMatch = input.match(/organizer=["']?([^"'\s\]]+)["']?/);
    const eventId = idMatch[1].replace(/[^a-zA-Z0-9-]/g, "");
    const organizer = orgMatch?.[1]?.replace(/[^a-zA-Z0-9-]/g, "") || "";
    const organizerParam = organizer ? `?o=${organizer}` : "";
    return { url: `https://www.tickettailor.com/checkout/view-event/id/${eventId}${organizerParam}`, attrs };
  }

  return { url: null, attrs };
}

export const TicketTailorSection = ({
  ticketTailorShortcode,
  alignment = "none",
}: TicketTailorSectionProps) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!ticketTailorShortcode || !containerRef.current) return;

    const { url, attrs } = parseTicketTailorInput(ticketTailorShortcode);

    if (!url) {
      setError("Invalid embed format – paste your TicketTailor shortcode or HTML");
      return;
    }

    setError(null);
    setLoading(true);

    // Clear container
    containerRef.current.innerHTML = "";

    // Widget.js reads this element's width synchronously when it runs and uses
    // it to pick its iframe layout. It must have a stable, non-zero width before
    // the script executes — otherwise the widget renders its mobile stacked layout.
    const widgetDiv = document.createElement("div");
    widgetDiv.className = "tt-widget";
    widgetDiv.style.minHeight = "400px";
    widgetDiv.style.width = "100%";
    containerRef.current.appendChild(widgetDiv);

    // Create script element with official embed attributes
    const script = document.createElement("script");
    script.src = "https://cdn.tickettailor.com/js/widgets/min/widget.js";
    script.async = true;
    script.setAttribute("data-url", url);
    script.setAttribute("data-type", "inline");

    // Apply any parsed inline attributes (with validation)
    Object.entries(attrs).forEach(([key, value]) => {
      if (!isValidAttrValue(key, value)) return;
      script.setAttribute(`data-inline-${key.replace(/_/g, "-")}`, value);
    });

    script.onload = () => {
      setLoading(false);
    };

    script.onerror = (e) => {
      console.error("[TicketTailor] widget.js failed to load", e);
      setLoading(false);
      setError("Failed to load TicketTailor widget");
    };

    // Append script inside the widget div (official embed structure)
    widgetDiv.appendChild(script);

    // Cleanup on unmount
    const containerEl = containerRef.current;
    return () => {
      script.remove();
      if (containerEl) {
        containerEl.innerHTML = "";
      }
    };
  }, [ticketTailorShortcode, alignment]);

  if (!ticketTailorShortcode) {
    return (
      <div className="text-center py-8 text-muted-foreground">
        No TicketTailor embed configured
      </div>
    );
  }

  // Alignment via auto-margins + max-width (not flex — flex collapses the .tt-widget
  // child to zero width before widget.js can measure it, triggering mobile layout).
  // "none" uses full container width; left/center/right cap width and align via margins.
  const alignmentClass =
    alignment === "left" ? "max-w-2xl mr-auto"
    : alignment === "right" ? "max-w-2xl ml-auto"
    : alignment === "center" ? "max-w-2xl mx-auto"
    : "";
  const containerClass = `ticket-tailor-container min-h-[400px] w-full ${alignmentClass}`.trim();

  return (
    <>
      {error && (
        <div role="alert" className="text-center py-8 text-destructive">
          {error}
        </div>
      )}
      {loading && !error && (
        <div className="text-center py-4 text-muted-foreground text-sm">
          Loading tickets...
        </div>
      )}
      <div ref={containerRef} className={containerClass} style={error ? { display: "none" } : undefined} />
    </>
  );
};
