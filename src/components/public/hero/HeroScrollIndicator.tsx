import { ChevronDown } from "lucide-react";
import { usePreviewDocument } from "@/components/public/PreviewDocumentContext";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { t } from "@/lib/public/ui-strings";
import {
  HERO_SCROLL_ICON_MAP,
  type HeroScrollIcon,
} from "./hero-scroll-icons";

interface HeroScrollIndicatorProps {
  /** DOM id of the section to scroll to (e.g. "section-12"). */
  targetSectionId?: string;
  /** Chevron color. Defaults to the on-primary text color. */
  color?: string;
  /** Which icon to render. Defaults to a single chevron. */
  icon?: HeroScrollIcon;
}

export function HeroScrollIndicator({
  targetSectionId,
  color = "var(--primary-foreground)",
  icon = "chevron",
}: HeroScrollIndicatorProps) {
  const previewDoc = usePreviewDocument();
  const lang = usePublicLanguageCode();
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

  const Icon = HERO_SCROLL_ICON_MAP[icon] ?? ChevronDown;

  return (
    <button
      type="button"
      aria-label={t("chromeScrollNext", lang)}
      className="absolute bottom-8 left-1/2 -translate-x-1/2 animate-bounce cursor-pointer z-10"
      onClick={handleScroll}
    >
      <Icon className="h-8 w-8" style={{ color }} />
    </button>
  );
}
