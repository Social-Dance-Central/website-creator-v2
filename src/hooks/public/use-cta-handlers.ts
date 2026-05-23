import { useCallback } from "react";
import type { Page } from "@/types";

interface UseCTAHandlersProps {
  page: Page;
  isPreview?: boolean;
}

export function useCTAHandlers({ page, isPreview = false }: UseCTAHandlersProps) {
  const normalizeUrl = (url: string): string => {
    if (!url) return "#";
    if (url.startsWith("http://") || url.startsWith("https://") || url.startsWith("/")) {
      return url;
    }
    return `https://${url}`;
  };

  const handleCTA = useCallback((type?: string, target?: string) => {
    const ctaType = type || page.main_cta_type;
    const ctaTarget = target || page.main_cta_target;

    if (ctaType === "whatsapp") {
      if (isPreview) return;
      window.open(`https://wa.me/${(ctaTarget ?? "").replace(/[^0-9]/g, "")}`, "_blank");
    } else if (ctaType === "url") {
      if (isPreview) return;
      window.open(normalizeUrl(ctaTarget || ""), "_blank");
    } else if (ctaType === "scroll-to-section") {
      const element = document.getElementById(`section-${ctaTarget ?? ""}`);
      if (element) {
        element.scrollIntoView({ behavior: "smooth" });
      }
    }
  }, [page.main_cta_type, page.main_cta_target, isPreview]);

  const handleBottomCTA = useCallback(() => {
    handleCTA(
      page.bottom_cta_type || page.main_cta_type,
      page.bottom_cta_target || page.main_cta_target
    );
  }, [page, handleCTA]);

  const handleFloatingCTA = useCallback(() => {
    handleCTA(
      page.floating_cta_type || page.main_cta_type,
      page.floating_cta_target || page.main_cta_target
    );
  }, [page, handleCTA]);

  return {
    handleCTA,
    handleBottomCTA,
    handleFloatingCTA,
  };
}
