/**
 * @file AppHighlight.tsx
 * @description The spot under the points on the festival app's home (a Highlight
 * section, see src/lib/public/app-highlight.ts): the buttons switched on in the
 * editor (up to two, stacked in list order), or the logo when none is. A button is one link (a page or a URL, via
 * the CTA link resolver, so the editor preview navigates in place); its look is
 * either the default gradient pill with the label or the organizer's own HTML +
 * CSS, sanitized like an HTML Block (no scripts) and kept in a shadow root when it
 * has CSS, so it can't restyle the app. Renders nothing with neither. Export-safe.
 */
import { SafeHtml } from "@/components/shared/SafeHtml";
import { useCtaAnchorProps } from "@/lib/public/cta-link";
import { scheduleImage } from "@/lib/public/schedule-images";
import type { HighlightButton, PublicHighlight } from "@/lib/public/app-highlight";
import { cn } from "@/lib/utils";
import type { Section } from "@/types";

interface AppHighlightProps {
  highlight: PublicHighlight;
  /** All of the page's sections, to resolve a link to a page or section. */
  sections?: Section[];
  /** Alt text for the logo when the section sets none (the page tagline). */
  logoFallbackAlt?: string;
  className?: string;
}

const DEFAULT_LOOK =
  "inline-flex min-h-[3.5rem] max-w-full items-center justify-center rounded-[1.75rem_0.75rem_1.75rem_0.75rem] " +
  "px-8 py-3 text-center text-lg font-black uppercase leading-tight tracking-wider text-white animate-neon-pulse";

function HighlightLink({ button, sections }: { button: HighlightButton; sections?: Section[] }) {
  const anchor = useCtaAnchorProps(button.linkType, button.link, sections);
  const custom = button.html.trim() !== "" || button.css.trim() !== "";
  const label = button.label.trim() || button.name.trim();
  const body = custom ? (
    <SafeHtml
      mode="embed"
      html={button.css.trim() ? `<style>${button.css}</style>${button.html}` : button.html}
    />
  ) : (
    <span
      className={DEFAULT_LOOK}
      style={{
        fontFamily: "var(--font-heading)",
        backgroundImage: "linear-gradient(120deg, var(--primary), var(--accent), var(--gradient-end))",
        textShadow: "0 1px 3px rgb(0 0 0 / 0.5)",
      }}
    >
      {label}
    </span>
  );
  const shared = {
    "data-highlight-button": button.id,
    // Custom code may hold no text: the label names the link for screen readers.
    "aria-label": custom && label ? label : undefined,
    className: "block max-w-full text-center no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] rounded-lg",
  };
  // No usable link yet (editor half-way): still show the look, not a dead link.
  if (!anchor) return <div {...shared}>{body}</div>;
  return <a {...shared} {...anchor}>{body}</a>;
}

export function AppHighlight({ highlight, sections, logoFallbackAlt, className }: AppHighlightProps) {
  const { buttons, logo } = highlight;
  if (!buttons.length && !logo) return null;
  return (
    <div data-app-highlight={buttons.length ? "button" : "logo"} className={cn("mx-auto w-full max-w-md px-6", className)}>
      {buttons.length ? (
        // Each stays as wide as the spot (like a single one); a second sits below.
        <div className="grid gap-3">
          {buttons.map((b) => <HighlightLink key={b.id} button={b} sections={sections} />)}
        </div>
      ) : logo && (
        <img
          {...scheduleImage(logo, "competitionLogo")}
          alt={highlight.logoAlt ?? logoFallbackAlt ?? ""}
          decoding="async"
          data-competition-logo
          className="mx-auto h-auto max-h-28 w-full max-w-xs object-contain"
        />
      )}
    </div>
  );
}
