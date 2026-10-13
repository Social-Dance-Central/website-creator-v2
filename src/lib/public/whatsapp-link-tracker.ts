import { trackMetaPixelEvent } from "@/lib/meta-pixel";
import { trackGoogleEvent, trackGoogleAdsConversion } from "@/lib/google-tags";

/** A contact channel the site measures as a lead (email is deliberately not one). */
export type ContactChannel = "whatsapp" | "phone";

/** GA4 event fired for every contact lead, whatever the channel (the general "contact" key event). */
export const GA4_GENERAL_LEAD_EVENT = "generar_lead";

/** GA4 event per contact channel — the key events Google Ads imports from GA4. */
const GA4_CHANNEL_LEAD_EVENT: Record<ContactChannel, string> = {
  whatsapp: "generate_lead_whatsapp",
  phone: "generate_lead_phone",
};

/** Meta Pixel event per channel: WhatsApp is a "Lead" (like a form submit), a call a "Contact". */
const META_CHANNEL_EVENT: Record<ContactChannel, string> = {
  whatsapp: "Lead",
  phone: "Contact",
};

/**
 * Report one click on a contact channel: the Meta Pixel event, the channel's GA4 key event
 * (`generate_lead_whatsapp` / `generate_lead_phone`) plus the general `generar_lead`, and the
 * channel's own Google Ads conversion label. Shared by the platform CTA anchors (cta-link.ts) and
 * the hand-written-link listener below so both report identically. Every tag call is a no-op
 * until its consent loads the tag (see meta-pixel.ts / google-tags.ts).
 */
export function trackContactClick(channel: ContactChannel): void {
  trackMetaPixelEvent(META_CHANNEL_EVENT[channel]);
  trackGoogleEvent(GA4_CHANNEL_LEAD_EVENT[channel]);
  trackGoogleEvent(GA4_GENERAL_LEAD_EVENT);
  trackGoogleAdsConversion(channel);
}

let installed = false;

/**
 * Report hand-written contact links — `wa.me` (WhatsApp) and `tel:` (phone) anchors typed into
 * rich-text bodies, which render as plain DOM anchors with no React handler — exactly like the
 * platform contact buttons (see {@link trackContactClick}).
 *
 * Platform CTA anchors carry `data-sdc-cta` (set in cta-link.ts) and are skipped here —
 * they already fire their own events via `buildCtaAnchorProps`, so tracking them again
 * would double-count.
 *
 * Every tag call is a no-op until consent loads the tag (see meta-pixel.ts /
 * google-tags.ts), so this listener is consent-safe and can be installed unconditionally.
 * Delegated + idempotent, so it survives SPA navigation and component re-mounts.
 */
export function initWhatsappLinkTracking(): void {
  if (installed || typeof document === "undefined") return;
  installed = true;
  document.addEventListener("click", (e) => {
    const target = e.target as Element | null;
    const anchor = target?.closest('a[href*="wa.me"], a[href^="tel:"]') as HTMLAnchorElement | null;
    if (!anchor) return;
    if (anchor.closest("[data-sdc-cta]")) return; // platform button — already tracked
    const href = anchor.getAttribute("href") ?? "";
    trackContactClick(href.startsWith("tel:") ? "phone" : "whatsapp");
  });
}
