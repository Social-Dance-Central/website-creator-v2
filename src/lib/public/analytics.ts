/**
 * @file analytics.ts
 * @description The ONE tracking entry point for the public/exported site.
 *
 * UI code reports what happened in platform terms — `track({ name: "contact_click",
 * channel: "whatsapp" })` — and never calls a vendor directly. Each destination below
 * translates those platform events into its own vocabulary (GA4 event names, Google Ads
 * conversion labels, Meta Pixel standard events). Every vendor call is consent-gated inside
 * its own module (google-tags.ts / meta-pixel.ts) and a no-op in the editor preview, so
 * `track()` is safe to call unconditionally.
 *
 * Per-site naming lives in the destinations, not at the call sites: GA4 lead event names come
 * from the site's settings (`getGa4LeadEventName`, defaults `generate_lead` /
 * `generate_lead_whatsapp` / `generate_lead_phone`), so one client's GA4 conventions never
 * leak into every other site.
 *
 * SECURITY DECISION — no tag manager: destinations are first-party code paths only. Do NOT
 * add a Google Tag Manager (or any other remote tag-manager / "custom script" container)
 * destination or mode: it lets a third party inject arbitrary JavaScript into every client
 * site, outside code review, CSP and the consent banner. Owner decision (2026-10-13).
 */

import { trackMetaPixelEvent } from "@/lib/meta-pixel";
import { getGa4LeadEventName, trackGoogleAdsConversion, trackGoogleEvent } from "@/lib/google-tags";

/** A contact channel the sites measure as a lead (email is deliberately not one). */
export type ContactChannel = "whatsapp" | "phone";

/** Platform-semantic events — vendor-neutral and stable across every client site. */
export type AnalyticsEvent =
  /** A click on a WhatsApp (`wa.me`) or phone (`tel:`) link — a lead. */
  | { name: "contact_click"; channel: ContactChannel }
  /** A click on a generic external link (not a contact channel, not same-site navigation). */
  | { name: "outbound_click" }
  /** A successful contact-form submission — a lead. */
  | { name: "form_submit" }
  /** A click on a call-to-action button that isn't covered by the events above. */
  | { name: "cta_click"; source: "blog_post"; postSlug: string };

interface Destination {
  send(event: AnalyticsEvent): void;
}

/** GA4 events + Google Ads conversions (gtag.js, see google-tags.ts). */
const googleDestination: Destination = {
  send(event) {
    switch (event.name) {
      case "contact_click":
        trackGoogleEvent(getGa4LeadEventName(event.channel === "whatsapp" ? "lead_whatsapp" : "lead_phone"));
        trackGoogleEvent(getGa4LeadEventName("lead"));
        trackGoogleAdsConversion(event.channel);
        return;
      case "outbound_click":
        trackGoogleEvent("cta_click", { link_type: "external" });
        return;
      case "form_submit":
        trackGoogleEvent(getGa4LeadEventName("lead"));
        return;
      case "cta_click":
        trackGoogleEvent("cta_click", { link_type: event.source, post_slug: event.postSlug });
        return;
    }
  },
};

/** Meta Pixel standard events (see meta-pixel.ts): WhatsApp/form = "Lead", call/outbound = "Contact". */
const metaDestination: Destination = {
  send(event) {
    switch (event.name) {
      case "contact_click":
        trackMetaPixelEvent(event.channel === "whatsapp" ? "Lead" : "Contact");
        return;
      case "outbound_click":
        trackMetaPixelEvent("Contact");
        return;
      case "form_submit":
        trackMetaPixelEvent("Lead");
        return;
      case "cta_click":
        return; // a soft touch — not a Meta standard event
    }
  },
};

const DESTINATIONS: readonly Destination[] = [googleDestination, metaDestination];

/** Report a platform event to every destination (each one consent-gated, preview-safe). */
export function track(event: AnalyticsEvent): void {
  for (const destination of DESTINATIONS) destination.send(event);
}
