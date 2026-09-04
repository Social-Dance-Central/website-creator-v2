import { ExternalLink, MessageCircle, ArrowDown } from "lucide-react";
import type { Section } from "@/types";
import { RichButtonLabel } from "@/components/shared/RichButtonLabel";
import { useCtaAnchorProps } from "@/lib/public/cta-link";

interface ButtonSectionProps {
  buttonLabel?: string;
  buttonType?: string;
  buttonTarget?: string;
  buttonAlignment?: string;
  buttonStyle?: string;
  buttonSubtitle?: string;
  /** All sections — needed so a section/page target resolves to the right route. */
  sections?: Section[];
}

export default function ButtonSection({
  buttonLabel = "Click Here",
  buttonType = "url",
  buttonTarget = "#",
  buttonAlignment = "center",
  buttonStyle = "primary",
  buttonSubtitle,
  sections,
}: ButtonSectionProps) {
  // Real anchor (scroll / external / internal); editor preview intercepts the click.
  const anchor = useCtaAnchorProps(buttonType, buttonTarget, sections);

  const safeAlignment =
    buttonAlignment === "left" ? "left" : buttonAlignment === "right" ? "right" : "center";

  const alignmentClass =
    safeAlignment === "center"
      ? "items-center text-center"
      : safeAlignment === "right"
        ? "items-end text-right"
        : "items-start text-left";

  function getIcon() {
    switch (buttonType) {
      case "whatsapp":
        return <MessageCircle className="h-5 w-5" />;
      case "scroll":
        return <ArrowDown className="h-5 w-5" />;
      default:
        return <ExternalLink className="h-5 w-5" />;
    }
  }

  const variantClass =
    buttonStyle === "outline"
      ? "border border-border bg-background hover:bg-muted text-foreground"
      : buttonStyle === "secondary"
        ? "bg-secondary text-secondary-foreground hover:bg-secondary/80"
        : "bg-primary text-primary-foreground hover:bg-primary/90";

  return (
    <div className={`flex flex-col ${alignmentClass} py-4`}>
      {buttonSubtitle && (
        <p className="text-lg text-muted-foreground mb-4 max-w-md">{buttonSubtitle}</p>
      )}
      {anchor ? (
        <a
          {...anchor}
          className={`inline-flex items-center gap-2 text-lg px-6 sm:px-8 py-3 rounded-lg font-medium hover-lift-effect max-w-full whitespace-normal text-center transition-colors ${variantClass}`}
        >
          <RichButtonLabel label={buttonLabel} />
          {getIcon()}
        </a>
      ) : (
        <button
          type="button"
          className={`inline-flex items-center gap-2 text-lg px-6 sm:px-8 py-3 rounded-lg font-medium hover-lift-effect max-w-full whitespace-normal text-center transition-colors ${variantClass}`}
        >
          <RichButtonLabel label={buttonLabel} />
          {getIcon()}
        </button>
      )}
    </div>
  );
}
