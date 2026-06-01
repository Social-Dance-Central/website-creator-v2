import { ExternalLink, MessageCircle, ArrowDown } from "lucide-react";
import { normalizeUrl, internalPathSlug } from "@/lib/public/url-utils";
import { usePreviewNav } from "@/components/public/PreviewNavContext";
import { usePreviewDocument } from "@/components/public/PreviewDocumentContext";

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
  const previewNavigate = usePreviewNav();
  const previewDoc = usePreviewDocument();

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
      const element = previewDoc.getElementById(`section-${buttonTarget}`);
      if (element) {
        element.scrollIntoView({ behavior: "smooth" });
      }
    } else if (buttonTarget) {
      // In the editor preview, internal-page targets switch the preview pane
      // instead of opening a dead new tab (matches nav-menu behavior).
      const slug = internalPathSlug(buttonTarget);
      if (previewNavigate && slug !== null) {
        previewNavigate(slug || null);
        return;
      }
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
