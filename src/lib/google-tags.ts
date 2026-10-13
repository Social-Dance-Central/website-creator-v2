/**
 * @file google-tags.ts
 * @description Shared runtime for Google tags — GA4 (Google Analytics 4) + Google Ads — on the
 * exported/published site. Uses `gtag.js` **directly** (NOT Google Tag Manager / a GTM container).
 *
 * Consent-first, per category: no `gtag.js` request is made until the visitor grants a consent
 * category that a configured tag needs. GA4 is **analytics** (`config` only with analytics
 * consent); Google Ads is **marketing** (`config` + conversions only with marketing consent). A
 * single `gtag.js` load serves both ids.
 *
 * Google Consent Mode v2 (basic): right after the `gtag` stub is defined — before any `config` —
 * we queue `consent default` with every signal denied, then `consent update` with the visitor's
 * stored choice (`analytics_storage` ← analytics; `ad_storage` / `ad_user_data` /
 * `ad_personalization` ← marketing). Every later decision change sends another `consent update`.
 *
 * The exported `<head>` only advertises the configured ids via `window.__ga4Id`,
 * `window.__googleAdsId`, `window.__googleAdsConversionLabel` (WhatsApp) and
 * `window.__googleAdsPhoneConversionLabel` (phone); the actual `gtag.js` load +
 * `config` happens here in `applyGoogleTagsConsent()` (on mount for a returning consented visitor,
 * or right after they decide). All of this is a no-op in the editor preview, where no ids are
 * injected.
 */

import { getCookiePreferences } from "@/lib/cookie-consent";

/** Google's `gtag` function (queue stub + real fn share this call signature). */
type GtagFn = (...args: unknown[]) => void;

interface GoogleTagsWindow {
  gtag?: GtagFn;
  dataLayer?: unknown[];
  __ga4Id?: string;
  __googleAdsId?: string;
  __googleAdsConversionLabel?: string;
  __googleAdsPhoneConversionLabel?: string;
  /** Per-site GA4 lead event names (only the keys the site overrides). */
  __ga4LeadEvents?: Partial<Record<Ga4LeadEventKey, string>>;
  __googleTagsLoaded?: boolean;
  __ga4Configured?: boolean;
  __googleAdsConfigured?: boolean;
}

/** The gtag.js loader source (the direct tag, not a GTM container). */
const GTAG_SRC = "https://www.googletagmanager.com/gtag/js";

type ConsentState = "granted" | "denied";

/** A contact channel that carries its own Google Ads conversion action. */
export type AdsConversionChannel = "whatsapp" | "phone";

/** The GA4 lead events whose names a site can override (Advanced → Google tags). */
export type Ga4LeadEventKey = "lead" | "lead_whatsapp" | "lead_phone";

/**
 * Default GA4 lead event names: `generate_lead` is GA4's recommended lead event; the
 * per-channel ones add the contact channel. A site whose GA4 property uses other key events
 * (e.g. a Spanish `generar_lead`) overrides them in its settings instead of in code.
 */
export const DEFAULT_GA4_LEAD_EVENTS: Readonly<Record<Ga4LeadEventKey, string>> = {
  lead: "generate_lead",
  lead_whatsapp: "generate_lead_whatsapp",
  lead_phone: "generate_lead_phone",
};

/** GA4 event-name rule: starts with a letter; letters, digits, underscores; max 40 chars. */
export const GA4_EVENT_NAME_RE = /^[A-Za-z][A-Za-z0-9_]{0,39}$/;

function googleWindow(): GoogleTagsWindow | undefined {
  if (typeof window === "undefined") return undefined;
  return window as unknown as GoogleTagsWindow;
}

/** The configured GA4 measurement id (`G-…`), injected into the exported `<head>`. Undefined in the
 *  editor preview and on sites without Google tags — which keeps every side effect export-only. */
export function getGa4Id(): string | undefined {
  return googleWindow()?.__ga4Id;
}

/** The configured Google Ads id (`AW-…`), injected into the exported `<head>`. */
export function getGoogleAdsId(): string | undefined {
  return googleWindow()?.__googleAdsId;
}

/** The configured Google Ads conversion label (the `<label>` in `AW-XXXX/<label>`) for a contact
 *  channel. The historical single label (`google_ads_conversion_label`) is the WhatsApp one. */
export function getGoogleAdsConversionLabel(
  channel: AdsConversionChannel = "whatsapp",
): string | undefined {
  const w = googleWindow();
  return channel === "phone" ? w?.__googleAdsPhoneConversionLabel : w?.__googleAdsConversionLabel;
}

/** The site's GA4 name for a lead event, falling back to the default when unset/invalid. */
export function getGa4LeadEventName(key: Ga4LeadEventKey): string {
  const custom = googleWindow()?.__ga4LeadEvents?.[key];
  return typeof custom === "string" && GA4_EVENT_NAME_RE.test(custom) ? custom : DEFAULT_GA4_LEAD_EVENTS[key];
}

/** True when the exported page advertises at least one Google id (⇒ Google tags enabled). */
export function isGoogleTagsConfigured(): boolean {
  return Boolean(getGa4Id() || getGoogleAdsId());
}

/** Returns the `gtag` global once the library has actually loaded (⇒ consent granted), else undefined. */
export function getGtag(): GtagFn | undefined {
  const w = googleWindow();
  return w?.__googleTagsLoaded ? w.gtag : undefined;
}

/** Consent Mode v2 signals for the visitor's analytics / marketing decision. */
function consentSignals(analytics: boolean, marketing: boolean): Record<string, ConsentState> {
  const ads: ConsentState = marketing ? "granted" : "denied";
  return {
    analytics_storage: analytics ? "granted" : "denied",
    ad_storage: ads,
    ad_user_data: ads,
    ad_personalization: ads,
  };
}

/**
 * Defines the `gtag` queue, queues Consent Mode defaults (all denied) + the current decision, and
 * injects `gtag.js` for the first id the visitor consented to. Does NOT `config` any
 * id — `applyGoogleTagsConsent` does that per consent category. Idempotent via
 * `window.__googleTagsLoaded`. Only called once a category a configured tag needs is granted.
 */
function loadGoogleTags(primaryId: string, analytics: boolean, marketing: boolean): void {
  const w = googleWindow();
  if (!w || w.__googleTagsLoaded) return;

  const dataLayer = w.dataLayer || (w.dataLayer = []);
  // gtag.js only processes dataLayer entries that are the `arguments` object of a gtag call — a
  // rest-parameter array is silently ignored (no js/config/event ever reaches Google). This must
  // stay a plain `function` pushing `arguments`, exactly like Google's snippet.
  const gtag = function () {
    // eslint-disable-next-line prefer-rest-params
    dataLayer.push(arguments);
  } as GtagFn;
  w.gtag = gtag;
  w.__googleTagsLoaded = true;

  gtag("consent", "default", consentSignals(false, false));
  gtag("consent", "update", consentSignals(analytics, marketing));
  gtag("js", new Date());

  const script = document.createElement("script");
  script.async = true;
  script.src = `${GTAG_SRC}?id=${encodeURIComponent(primaryId)}`;
  document.head.appendChild(script);
}

/**
 * Reconcile the Google tags with the visitor's stored decision. Called on mount and whenever the
 * choice changes. No-op unless Google tags are configured for this (exported) site.
 *  - analytics granted + GA4 id → load gtag.js (once) and `config` GA4 (auto `page_view`).
 *  - marketing granted + Ads id → load gtag.js (once) and `config` Google Ads.
 *  - nothing needed granted / undecided → never load, so no request is made without consent.
 *  - already loaded → `consent update` with the new decision (gtag.js has no hard "unload"; a
 *    revocation stops cookies/ad signals now and the tag is not loaded on the next page view).
 */
export function applyGoogleTagsConsent(): void {
  if (!isGoogleTagsConfigured()) return; // Not the exported site, or Google tags disabled.
  const w = googleWindow();
  if (!w) return;
  const prefs = getCookiePreferences();
  const analytics = prefs?.analytics === true;
  const marketing = prefs?.marketing === true;
  const ga4Id = getGa4Id();
  const adsId = getGoogleAdsId();
  const wantGa4 = Boolean(ga4Id) && analytics;
  const wantAds = Boolean(adsId) && marketing;

  if (w.__googleTagsLoaded) {
    getGtag()?.("consent", "update", consentSignals(analytics, marketing));
  } else {
    if (!wantGa4 && !wantAds) return;
    loadGoogleTags((wantGa4 ? ga4Id : adsId) as string, analytics, marketing);
  }

  const gtag = getGtag();
  if (!gtag) return;
  if (wantGa4 && !w.__ga4Configured) {
    gtag("config", ga4Id);
    w.__ga4Configured = true;
  }
  if (wantAds && !w.__googleAdsConfigured) {
    gtag("config", adsId);
    w.__googleAdsConfigured = true;
  }
}

/**
 * Send a GA4 event (e.g. "generate_lead", "cta_click"). No-op unless gtag has loaded — which only
 * happens on the exported site after consent — so pre-consent and editor-preview clicks never
 * leak an event.
 */
export function trackGoogleEvent(name: string, params?: Record<string, unknown>): void {
  const gtag = getGtag();
  if (!gtag) return;
  if (params) gtag("event", name, params);
  else gtag("event", name);
}

/**
 * Fire the Google Ads conversion for a contact channel —
 * `gtag('event', 'conversion', { send_to: 'AW-XXXX/<channel label>' })`. No-op unless Google Ads
 * has been `config`ed (⇒ marketing consent) AND that channel's label is configured, so a GA4-only
 * site / analytics-only visitor never emits an Ads hit and a phone click never borrows the
 * WhatsApp label.
 */
export function trackGoogleAdsConversion(
  channel: AdsConversionChannel,
  params?: Record<string, unknown>,
): void {
  const gtag = getGtag();
  if (!gtag || !googleWindow()?.__googleAdsConfigured) return;
  const adsId = getGoogleAdsId();
  const label = getGoogleAdsConversionLabel(channel);
  if (!adsId || !label) return;
  gtag("event", "conversion", { send_to: `${adsId}/${label}`, ...params });
}
