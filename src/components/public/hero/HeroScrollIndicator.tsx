import { ChevronDown } from "lucide-react";
import { usePreviewDocument } from "@/components/public/PreviewDocumentContext";

interface HeroScrollIndicatorProps {
  /** DOM id of the section to scroll to (e.g. "section-12"). */
  targetSectionId?: string;
  /** Chevron color. Defaults to the on-primary text color. */
  color?: string;
}

export function HeroScrollIndicator({
  targetSectionId,
  color = "var(--primary-foreground)",
}: HeroScrollIndicatorProps) {
  const previewDoc = usePreviewDocument();
  const handleScroll = () => {
    if (targetSectionId) {
      const element = previewDoc.getElementById(targetSectionId);
      if (element) {
        element.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
    }
    const view = previewDoc.defaultView ?? window;
    view.scrollBy({ top: view.innerHeight, behavior: "smooth" });
  };

  return (
    <button
      type="button"
      aria-label="Scroll to next section"
      className="absolute bottom-8 left-1/2 -translate-x-1/2 animate-bounce cursor-pointer z-10"
      onClick={handleScroll}
    >
      <ChevronDown className="h-8 w-8" style={{ color }} />
    </button>
  );
}
