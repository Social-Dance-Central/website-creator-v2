import { useCallback } from "react";
import type { Page } from "@/types";
import { usePreviewDocument } from "@/components/public/PreviewDocumentContext";
import { goToSection } from "@/lib/public/section-navigation";
import { resolveInheritedCta } from "@/lib/public/cta-link";
import { internalPathSlug } from "@/lib/public/url-utils";

interface UseCTAHandlersProps {
  page: Page;
  isPreview?: boolean;
  /** Preview-only: switch the preview pane when a CTA targets a sub-page. */
  onPreviewNavigate?: (slug: string | null) => void;
}

export function useCTAHandlers({ page, isPreview = false, onPreviewNavigate }: UseCTAHandlersProps) {
  // The page may render inside the editor preview <iframe>; resolve scroll
  // targets in that document, not the global one.
  const previewDoc = usePreviewDocument();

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

    if (ctaType === "scroll-to-section") {
      goToSection(ctaTarget ?? "", {
        sections: page.sections ?? [],
        doc: previewDoc,
        isPreview,
        onPreviewNavigate,
      });
      return;
    }

    // In the editor preview: an internal sub-page target switches the preview
    // pane; external destinations (external url / whatsapp) are intentionally
    // not opened. Mirrors PublicLanding's runCta so all three renderers share
    // one CTA implementation.
    if (isPreview) {
      const slug = internalPathSlug(ctaTarget ?? "");
      if (onPreviewNavigate && ctaType !== "whatsapp" && slug !== null) {
        onPreviewNavigate(slug || null);
      }
      return;
    }

    if (ctaType === "whatsapp") {
      window.open(`https://wa.me/${(ctaTarget ?? "").replace(/[^0-9]/g, "")}`, "_blank");
    } else if (ctaType === "url") {
      window.open(normalizeUrl(ctaTarget || ""), "_blank");
    }
  }, [page.main_cta_type, page.main_cta_target, page.sections, isPreview, previewDoc, onPreviewNavigate]);

  const handleBottomCTA = useCallback(() => {
    const { type, target } = resolveInheritedCta(
      page.bottom_cta_type, page.bottom_cta_target, page.main_cta_type, page.main_cta_target,
    );
    handleCTA(type, target);
  }, [page, handleCTA]);

  const handleFloatingCTA = useCallback(() => {
    const { type, target } = resolveInheritedCta(
      page.floating_cta_type, page.floating_cta_target, page.main_cta_type, page.main_cta_target,
    );
    handleCTA(type, target);
  }, [page, handleCTA]);

  return {
    handleCTA,
    handleBottomCTA,
    handleFloatingCTA,
  };
}
