/**
 * @file ButtonSection.tsx
 * @description Renders a single prominent CTA button with customizable styling and action.
 */

import { Button } from "@/components/ui/button";
import { ExternalLink, MessageCircle, ArrowDown } from "lucide-react";

interface ButtonSectionProps {
  buttonLabel?: string;
  buttonType?: "url" | "whatsapp" | "scroll";
  buttonTarget?: string;
  buttonAlignment?: "left" | "center" | "right";
  buttonStyle?: "primary" | "outline" | "secondary";
  buttonSubtitle?: string;
}

export const ButtonSection = ({
  buttonLabel = "Click Here",
  buttonType = "url",
  buttonTarget = "#",
  buttonAlignment = "center",
  buttonStyle = "primary",
  buttonSubtitle,
}: ButtonSectionProps) => {
  const alignmentClasses = {
    left: "items-start text-left",
    center: "items-center text-center",
    right: "items-end text-right",
  };

  // Normalize URL - add protocol if missing
  const normalizeUrl = (url: string): string => {
    if (!url) return "#";
    if (url.startsWith("http://") || url.startsWith("https://") || url.startsWith("/")) {
      return url;
    }
    return `https://${url}`;
  };

  const handleClick = () => {
    if (buttonType === "whatsapp" && buttonTarget) {
      const cleanNumber = buttonTarget.replace(/\D/g, "");
      window.open(`https://wa.me/${cleanNumber}`, "_blank");
    } else if (buttonType === "scroll" && buttonTarget) {
      const element = document.getElementById(`section-${buttonTarget}`);
      if (element) {
        element.scrollIntoView({ behavior: "smooth" });
      }
    } else if (buttonType === "url" && buttonTarget) {
      window.open(normalizeUrl(buttonTarget), "_blank");
    }
  };

  const getIcon = () => {
    switch (buttonType) {
      case "whatsapp":
        return <MessageCircle className="h-5 w-5" />;
      case "scroll":
        return <ArrowDown className="h-5 w-5" />;
      default:
        return <ExternalLink className="h-5 w-5" />;
    }
  };

  const buttonVariant = buttonStyle === "outline" ? "outline" : buttonStyle === "secondary" ? "secondary" : "default";

  return (
    <div className={`flex flex-col ${alignmentClasses[buttonAlignment]} py-4`}>
      {buttonSubtitle && (
        <p className="text-lg text-muted-foreground mb-4 max-w-md">
          {buttonSubtitle}
        </p>
      )}
      <Button
        onClick={handleClick}
        variant={buttonVariant}
        size="lg"
        className="text-lg px-6 sm:px-8 py-6 gap-2 hover-lift-effect max-w-full whitespace-normal text-center"
      >
        {buttonLabel}
        {getIcon()}
      </Button>
    </div>
  );
};
