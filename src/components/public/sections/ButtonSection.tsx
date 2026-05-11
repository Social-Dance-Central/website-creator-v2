import { ExternalLink, MessageCircle, ArrowDown } from "lucide-react";
import { normalizeUrl } from "@/lib/public/url-utils";

interface ButtonSectionProps {
  buttonLabel?: string;
  buttonType?: string;
  buttonTarget?: string;
  buttonAlignment?: string;
  buttonStyle?: string;
  buttonSubtitle?: string;
}

export default function ButtonSection({
  buttonLabel = "Click Here",
  buttonType = "url",
  buttonTarget = "#",
  buttonAlignment = "center",
  buttonStyle = "primary",
  buttonSubtitle,
}: ButtonSectionProps) {
  const safeAlignment =
    buttonAlignment === "left" ? "left" : buttonAlignment === "right" ? "right" : "center";

  const alignmentClass =
    safeAlignment === "center"
      ? "items-center text-center"
      : safeAlignment === "right"
        ? "items-end text-right"
        : "items-start text-left";

  function handleClick() {
    if (buttonType === "whatsapp" && buttonTarget) {
      const cleanNumber = buttonTarget.replace(/\D/g, "");
      window.open(`https://wa.me/${cleanNumber}`, "_blank");
    } else if (buttonType === "scroll" && buttonTarget) {
      const element = document.getElementById(`section-${buttonTarget}`);
      if (element) {
        element.scrollIntoView({ behavior: "smooth" });
      }
    } else if (buttonTarget) {
      window.open(normalizeUrl(buttonTarget), "_blank");
    }
  }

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
      <button
        type="button"
        onClick={handleClick}
        className={`inline-flex items-center gap-2 text-lg px-6 sm:px-8 py-3 rounded-lg font-medium hover-lift-effect max-w-full whitespace-normal text-center transition-colors ${variantClass}`}
      >
        {buttonLabel}
        {getIcon()}
      </button>
    </div>
  );
}
