/**
 * @file google-tags.ts
 * @description Shared runtime for Google tags — GA4 (Google Analytics 4) + Google Ads — on the
 * exported/published site. Uses `gtag.js` **directly** (NOT Google Tag Manager / a GTM container).
 *
 * Like the Meta Pixel — and unlike PostHog's cookieless default — this is strictly consent-first:
 * no `gtag.js` request is made and no events are sent until the visitor grants **marketing**
 * consent (the banner "Accept all" or the footer "Manage Cookies" dialog). A single `gtag.js`
 * load serves both the GA4 measurement id and the Google Ads id.
 *
 * The exported `<head>` only advertises the configured ids via `window.__ga4Id`,
 * `window.__googleAdsId`, and `window.__googleAdsConversionLabel`; the actual `gtag.js` load +
 * `config` happens here in `applyGoogleTagsConsent()` the moment marketing consent is present (on
 * mount for a returning consented visitor, or right after they accept). All of this is a no-op in
 * the editor preview, where no ids are injected.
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
  __googleTagsLoaded?: boolean;
}

/** The gtag.js loader source (the direct tag, not a GTM container). */
const GTAG_SRC = "https://www.googletagmanager.com/gtag/js";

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

/** The configured Google Ads conversion label (the `<label>` in `AW-XXXX/<label>`). */
export function getGoogleAdsConversionLabel(): string | undefined {
  return googleWindow()?.__googleAdsConversionLabel;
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

/**
 * Injects `gtag.js` for the primary id (GA4 if present, else Google Ads), defines the `gtag`
 * queue, and `config`s GA4 and/or Google Ads. GA4's `config` auto-sends the initial `page_view`.
 * Idempotent via `window.__googleTagsLoaded`. Only called once consent is known.
 */
function loadGoogleTags(ga4Id: string | undefined, adsId: string | undefined): void {
  const w = googleWindow();
  if (!w || w.__googleTagsLoaded) return;
  const primaryId = ga4Id || adsId;
  if (!primaryId) return;

  const dataLayer = w.dataLayer || (w.dataLayer = []);
  const gtag: GtagFn = function (...args: unknown[]) {
    dataLayer.push(args);
  };
  w.gtag = gtag;
  w.__googleTagsLoaded = true;

  const script = document.createElement("script");
  script.async = true;
  script.src = `${GTAG_SRC}?id=${encodeURIComponent(primaryId)}`;
  document.head.appendChild(script);

  gtag("js", new Date());
  if (ga4Id) gtag("config", ga4Id);
  if (adsId) gtag("config", adsId);
}

/**
 * Reconcile the Google tags with the visitor's stored decision. Called on mount and whenever the
 * choice changes. No-op unless Google tags are configured for this (exported) site.
 *  - marketing granted  → load gtag.js (once) and start GA4 + Ads tracking.
 *  - marketing declined / undecided → never load, so no request is ever made without consent.
 * (gtag.js has no post-hoc "revoke" like fbq; simply not loading it is the strongest guarantee.)
 */
export function applyGoogleTagsConsent(): void {
  if (!isGoogleTagsConfigured()) return; // Not the exported site, or Google tags disabled.
  const prefs = getCookiePreferences();
  if (prefs?.marketing === true) {
    loadGoogleTags(getGa4Id(), getGoogleAdsId());
  }
}

/**
 * Send a GA4 event (e.g. "generate_lead", "cta_click"). No-op unless gtag has loaded — which only
 * happens on the exported site after marketing consent — so pre-consent and editor-preview clicks
 * never leak an event.
 */
export function trackGoogleEvent(name: string, params?: Record<string, unknown>): void {
  const gtag = getGtag();
  if (!gtag) return;
  if (params) gtag("event", name, params);
  else gtag("event", name);
}

/**
 * Fire the (single, shared) Google Ads conversion — `gtag('event', 'conversion', { send_to })`.
 * No-op unless gtag has loaded AND both an Ads id and a conversion label are configured, so a site
 * that only runs GA4 (no Ads label) never emits a broken conversion hit.
 */
export function trackGoogleAdsConversion(params?: Record<string, unknown>): void {
  const gtag = getGtag();
  if (!gtag) return;
  const adsId = getGoogleAdsId();
  const label = getGoogleAdsConversionLabel();
  if (!adsId || !label) return;
  gtag("event", "conversion", { send_to: `${adsId}/${label}`, ...params });
}
