/**
 * @file ScrollIndicator.tsx
 * @description Bouncing chevron scroll-down indicator, rendered at the bottom of a hero.
 */

import { ChevronDown } from "lucide-react";
import { usePreviewDocument } from "@/components/public/PreviewDocumentContext";

interface ScrollIndicatorProps {
  targetSectionId?: string;
  color?: string;
}

export function ScrollIndicator({ targetSectionId, color = "#FFFFFF" }: ScrollIndicatorProps) {
  const previewDoc = usePreviewDocument();
  const handleScroll = () => {
    if (targetSectionId) {
      const el = previewDoc.getElementById(targetSectionId);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
    }
    const view = previewDoc.defaultView ?? window;
    view.scrollBy({ top: view.innerHeight, behavior: "smooth" });
  };

  return (
    <div
      className="absolute bottom-8 left-1/2 -translate-x-1/2 animate-bounce cursor-pointer z-10"
      onClick={handleScroll}
      role="button"
      aria-label="Scroll down"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          handleScroll();
        }
      }}
    >
      <ChevronDown className="h-8 w-8" style={{ color }} />
    </div>
  );
}
