import { trackMetaPixelEvent } from "@/lib/meta-pixel";
import { trackGoogleEvent, trackGoogleAdsConversion } from "@/lib/google-tags";

let installed = false;

/**
 * Report hand-written `wa.me` links (typed into rich-text bodies, which render as
 * plain DOM anchors with no React handler) as WhatsApp leads, matching the events
 * the platform WhatsApp buttons fire (Meta "Lead" + GA4 `generate_lead` + the Google
 * Ads conversion).
 *
 * Platform CTA anchors carry `data-sdc-cta` (set in cta-link.ts) and are skipped here —
 * they already fire their own events via `buildCtaAnchorProps`, so tracking them again
 * would double-count.
 *
 * Every tag call is a no-op until marketing consent loads the tag (see meta-pixel.ts /
 * google-tags.ts), so this listener is consent-safe and can be installed unconditionally.
 * Delegated + idempotent, so it survives SPA navigation and component re-mounts.
 */
export function initWhatsappLinkTracking(): void {
  if (installed || typeof document === "undefined") return;
  installed = true;
  document.addEventListener("click", (e) => {
    const target = e.target as Element | null;
    const anchor = target?.closest('a[href*="wa.me"]') as HTMLAnchorElement | null;
    if (!anchor) return;
    if (anchor.closest("[data-sdc-cta]")) return; // platform button — already tracked
    trackMetaPixelEvent("Lead");
    trackGoogleEvent("generate_lead");
    trackGoogleAdsConversion();
  });
}
