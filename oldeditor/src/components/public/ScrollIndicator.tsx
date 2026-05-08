import { ChevronDown } from "lucide-react";

interface ScrollIndicatorProps {
  targetSectionId?: string;
  color?: string;
}

export const ScrollIndicator = ({ targetSectionId, color = "#FFFFFF" }: ScrollIndicatorProps) => {
  const handleScroll = () => {
    if (targetSectionId) {
      const element = document.getElementById(targetSectionId);
      if (element) {
        element.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    } else {
      window.scrollBy({ top: window.innerHeight, behavior: "smooth" });
    }
  };

  return (
    <div className="absolute bottom-8 left-1/2 -translate-x-1/2 animate-bounce cursor-pointer z-10" onClick={handleScroll}>
      <ChevronDown className="h-8 w-8" style={{ color }} />
    </div>
  );
};
