import { Button } from "@/components/ui/button";
import { ExternalLink, MessageCircle, ChevronDown } from "lucide-react";
import { normalizeUrl } from "@/lib/public/urlUtils";

interface Link {
  label: string;
  type: "url" | "whatsapp" | "scroll";
  target: string;
}

interface LinksSectionProps {
  links?: Link[];
}

export const LinksSection = ({ links = [] }: LinksSectionProps) => {
  if (!links.length) {
    return <p className="text-muted-foreground text-sm md:text-base">No links added yet</p>;
  }

  const handleLinkClick = (link: Link) => {
    switch (link.type) {
      case "url":
        window.open(normalizeUrl(link.target), "_blank");
        break;
      case "whatsapp":
        window.open(`https://wa.me/${link.target.replace(/[^0-9]/g, "")}`, "_blank");
        break;
      case "scroll": {
        const element = document.getElementById(`section-${link.target}`);
        if (element) {
          element.scrollIntoView({ behavior: "smooth" });
        }
        break;
      }
    }
  };

  const getIcon = (link: Link) => {
    switch (link.type) {
      case "whatsapp":
        return <MessageCircle className="h-4 w-4 md:h-5 md:w-5 shrink-0" />;
      case "scroll":
        return <ChevronDown className="h-4 w-4 md:h-5 md:w-5 shrink-0" />;
      default:
        return <ExternalLink className="h-4 w-4 md:h-5 md:w-5 shrink-0" />;
    }
  };

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 md:gap-4">
      {links.map((link, index) => (
        <Button
          key={index}
          onClick={() => handleLinkClick(link)}
          variant="outline"
          className="w-full justify-start gap-2 md:gap-3 h-auto py-3 md:py-4 px-4 text-sm md:text-base"
        >
          {getIcon(link)}
          <span className="truncate">{link.label}</span>
        </Button>
      ))}
    </div>
  );
};
