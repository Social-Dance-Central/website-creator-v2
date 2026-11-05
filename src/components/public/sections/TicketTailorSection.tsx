import { useEffect, useState } from "react";
import { useInView } from "../../../hooks/public/use-in-view";

interface TicketTailorSectionProps {
  ticketTailorShortcode?: string;
  alignment?: string;
}

interface ParsedTicketTailor {
  url: string | null;
  attrs: Record<string, string>;
}

const TICKETTAILOR_URL_PATTERN = /^https:\/\/(www\.)?tickettailor\.com\//;
const ALPHANUMERIC_HYPHEN_UNDERSCORE = /^[a-zA-Z0-9_-]+$/;
// Its own, looser contract on purpose (optional "#", 3-8 digits), kept so saved widgets keep validating; not HEX_COLOR_PATTERN (css-color.ts).
const HEX_COLOR = /^#?[0-9a-fA-F]{3,8}$/;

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

function parseTicketTailorInput(input: string): ParsedTicketTailor {
  const attrs: Record<string, string> = {};

  const attrPatterns: Array<{ key: string; pattern: RegExp }> = [
    { key: "minimal", pattern: /minimal=["']?([^"'\s\]]+)["']?/ },
    { key: "show_logo", pattern: /show_logo=["']?([^"'\s\]]+)["']?/ },
    { key: "bg_fill", pattern: /bg_fill=["']?([^"'\s\]]+)["']?/ },
    { key: "inherit_ref_from_url_param", pattern: /inherit_ref_from_url_param=["']?([^"'\s\]]+)["']?/ },
    { key: "ref", pattern: /\bref=["']?([^"'\s\]]+)["']?/ },
  ];

  attrPatterns.forEach(({ key, pattern }) => {
    const match = input.match(pattern);
    if (match?.[1]) attrs[key] = match[1];
  });

  const dataInlinePattern = /data-inline-([a-z-]+)=["']([^"']+)["']/g;
  let dataMatch;
  while ((dataMatch = dataInlinePattern.exec(input)) !== null) {
    if (!dataMatch[1]) continue;
    const key = dataMatch[1].replace(/-/g, "_");
    if (dataMatch[2]) attrs[key] = dataMatch[2];
  }

  const urlAttrMatch = input.match(/url=["']([^"']+)["']/);
  if (urlAttrMatch?.[1]) {
    const url = urlAttrMatch[1];
    if (!TICKETTAILOR_URL_PATTERN.test(url)) return { url: null, attrs };
    return { url, attrs };
  }

  const dataUrlMatch = input.match(/data-url=["']([^"']+)["']/);
  if (dataUrlMatch?.[1]) {
    const url = dataUrlMatch[1];
    if (!TICKETTAILOR_URL_PATTERN.test(url)) return { url: null, attrs };
    return { url, attrs };
  }

  const idMatch = input.match(/id=["']?([^"'\s\]]+)["']?/);
  if (idMatch?.[1]) {
    const orgMatch = input.match(/organizer=["']?([^"'\s\]]+)["']?/);
    const eventId = idMatch[1].replace(/[^a-zA-Z0-9-]/g, "");
    const organizer = orgMatch?.[1]?.replace(/[^a-zA-Z0-9-]/g, "") ?? "";
    const organizerParam = organizer ? `?o=${organizer}` : "";
    return {
      url: `https://www.tickettailor.com/checkout/view-event/id/${eventId}${organizerParam}`,
      attrs,
    };
  }

  return { url: null, attrs };
}

export default function TicketTailorSection({
  ticketTailorShortcode,
  alignment = "none",
}: TicketTailorSectionProps) {
  // Defer loading the heavy third-party widget.js until the section nears the
  // viewport. Ticket sections are usually below the fold, so this keeps the
  // widget (script → injected checkout iframe) from contending with
  // above-the-fold / LCP resources during the initial page load. The widget's
  // own iframe app takes ~1.4s to boot (all-tickets → checkout, Cloudflare), so
  // we start ~1000px early — roughly a screen of lead time — to hide as much of
  // that latency as possible before the section is actually on screen.
  const { ref: containerRef, inView } = useInView({ rootMargin: "1000px 0px" });
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!ticketTailorShortcode || !containerRef.current || !inView) return;

    const { url, attrs } = parseTicketTailorInput(ticketTailorShortcode);

    if (!url) {
      setError("Invalid embed format – paste your TicketTailor shortcode or HTML");
      return;
    }

    setError(null);
    setLoading(true);

    containerRef.current.innerHTML = "";

    const widgetDiv = document.createElement("div");
    widgetDiv.className = "tt-widget";
    widgetDiv.style.minHeight = "400px";
    widgetDiv.style.width = "100%";
    containerRef.current.appendChild(widgetDiv);

    const script = document.createElement("script");
    script.src = "https://cdn.tickettailor.com/js/widgets/min/widget.js";
    script.async = true;
    script.setAttribute("data-url", url);
    script.setAttribute("data-type", "inline");

    Object.entries(attrs).forEach(([key, value]) => {
      if (!isValidAttrValue(key, value)) return;
      script.setAttribute(`data-inline-${key.replace(/_/g, "-")}`, value);
    });

    script.onload = () => { setLoading(false); };
    script.onerror = () => {
      setLoading(false);
      setError("Failed to load TicketTailor widget");
    };

    widgetDiv.appendChild(script);

    const containerEl = containerRef.current;
    return () => {
      script.remove();
      containerEl.innerHTML = "";
    };
  }, [ticketTailorShortcode, alignment, inView, containerRef]);

  if (!ticketTailorShortcode) {
    return (
      <div className="text-center py-8 text-muted-foreground">
        No TicketTailor embed configured
      </div>
    );
  }

  // TicketTailor's inline widget renders a fixed ~300px-wide <iframe> (its checkout/basket
  // column), which index.css forces to fill this container (`.ticket-tailor-container` rule)
  // so it displays big instead of a narrow left-pinned box. These classes then size and
  // position that now-full-width widget: max-w-4xl caps it and the auto-margins align it
  // (left/center/right); "none" leaves it full-bleed.
  const alignmentClass =
    alignment === "left"
      ? "max-w-4xl mr-auto"
      : alignment === "right"
        ? "max-w-4xl ml-auto"
        : alignment === "center"
          ? "max-w-4xl mx-auto"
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
      <div
        ref={containerRef}
        className={containerClass}
        style={error ? { display: "none" } : undefined}
      />
    </>
  );
}
