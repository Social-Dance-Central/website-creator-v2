import { track, type ContactChannel } from "./analytics";

let installed = false;

/**
 * Report hand-written contact links — `wa.me` (WhatsApp) and `tel:` (phone) anchors typed into
 * rich-text bodies, which render as plain DOM anchors with no React handler — as the same
 * `contact_click` platform event the contact buttons send (see analytics.ts).
 *
 * Platform CTA anchors carry `data-sdc-cta` (set in cta-link.ts) and are skipped here —
 * they already report via `buildCtaAnchorProps`, so tracking them again would double-count.
 *
 * Every destination is consent-gated (see google-tags.ts / meta-pixel.ts), so this listener
 * is consent-safe and can be installed unconditionally. Delegated + idempotent, so it
 * survives SPA navigation and component re-mounts.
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
    const channel: ContactChannel = href.startsWith("tel:") ? "phone" : "whatsapp";
    track({ name: "contact_click", channel });
  });
}
