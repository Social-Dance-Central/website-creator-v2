/**
 * @file cookie-consent.ts
 * @description Shared consent state for the cookie banner + "Manage Cookies" dialog and the
 * PostHog integration. Consent is persisted in localStorage (remembering a preference is
 * "strictly necessary"). PostHog runs cookieless/anonymous by default and only upgrades to
 * cookie-based tracking once the visitor explicitly consents.
 *
 * Capture model: anonymous (no cookie_preferences record) → identified (analytics:true) →
 * off (analytics:false, explicit opt-out via the footer dialog).
 *
 * Consent (and a plain "Dismiss") is only valid for CONSENT_TTL_DAYS. Past that the stored
 * decision is treated as absent so the banner re-prompts — matching EU DPA guidance that
 * consent should be refreshed periodically rather than kept indefinitely.
 */

import { z } from "zod";
import { getStorageItem, setStorageItem } from "@/lib/storage";

/** Explicit preferences written by the footer "Manage Cookies" dialog / banner Accept. */
export const STORAGE_KEY = "cookie_preferences";
/** Records that the first-visit banner was shown, so it does not reappear after Dismiss. */
export const BANNER_SEEN_KEY = "cookie_banner_seen";

/** How long a consent decision (or a Dismiss) stays valid before the banner re-prompts. */
export const CONSENT_TTL_DAYS = 180;
const CONSENT_TTL_MS = CONSENT_TTL_DAYS * 24 * 60 * 60 * 1000;

export const cookiePrefsSchema = z.object({
  essential: z.boolean(),
  analytics: z.boolean(),
  // Retained for backwards compatibility with previously-stored preferences. The UI no
  // longer offers a marketing category (no marketing scripts ship), so this is always false.
  marketing: z.boolean(),
  savedAt: z.string(),
});

export type CookiePreferences = z.infer<typeof cookiePrefsSchema>;

const bannerSeenSchema = z.object({ seenAt: z.string() });

/** True when an ISO timestamp is missing, unparseable, or older than the consent TTL. */
function isExpired(savedAt: string): boolean {
  const then = Date.parse(savedAt);
  if (Number.isNaN(then)) return true;
  return Date.now() - then > CONSENT_TTL_MS;
}

/** Minimal shape of the PostHog global we call into. */
interface PosthogLike {
  set_config?: (config: Record<string, unknown>) => void;
  opt_in_capturing?: () => void;
  opt_out_capturing?: () => void;
  reset?: () => void;
}

/** Returns the PostHog global if the (exported) page loaded it, else undefined.
 *  Undefined in the editor preview — which keeps all consent side effects export-only. */
export function getPosthog(): PosthogLike | undefined {
  if (typeof window === "undefined") return undefined;
  return (window as unknown as { posthog?: PosthogLike }).posthog;
}

/** The raw stored preference, regardless of age (null if absent/invalid). */
export function getCookiePreferences(): CookiePreferences | null {
  return getStorageItem<CookiePreferences>(STORAGE_KEY, cookiePrefsSchema);
}

/**
 * The stored preference only if it is still within the consent TTL. An expired decision is
 * treated as absent so PostHog falls back to anonymous and the banner re-prompts.
 */
export function getActiveCookiePreferences(): CookiePreferences | null {
  const prefs = getCookiePreferences();
  if (!prefs) return null;
  return isExpired(prefs.savedAt) ? null : prefs;
}

export function saveCookiePreferences(prefs: CookiePreferences): void {
  setStorageItem(STORAGE_KEY, prefs);
}

function getBannerSeen(): { seenAt: string } | null {
  return getStorageItem(BANNER_SEEN_KEY, bannerSeenSchema);
}

export function hasBannerBeenSeen(): boolean {
  return getBannerSeen() !== null;
}

export function markBannerSeen(now: string): void {
  setStorageItem(BANNER_SEEN_KEY, { seenAt: now });
}

/**
 * Whether the first-visit banner should be shown. It shows when there is no decision yet, or
 * when the most recent decision (an explicit preference, or a plain Dismiss) has aged past the
 * consent TTL and should be refreshed.
 */
export function shouldShowBanner(): boolean {
  const prefs = getCookiePreferences();
  if (prefs) return isExpired(prefs.savedAt);
  const seen = getBannerSeen();
  if (seen) return isExpired(seen.seenAt);
  return true;
}

/**
 * Push the current stored decision into PostHog. Called on mount and after the visitor
 * changes their choice. No-op when PostHog is absent (editor preview / analytics disabled).
 * Uses the TTL-aware preference so an expired decision reverts to anonymous.
 */
export function applyPosthogConsent(): void {
  const ph = getPosthog();
  if (!ph) return;
  const prefs = getActiveCookiePreferences();
  if (prefs?.analytics === true) {
    ph.set_config?.({ persistence: "localStorage+cookie" });
    ph.opt_in_capturing?.();
  } else if (prefs?.analytics === false) {
    // Explicit opt-out: stop capturing and clear any cookies/state a prior opt-in set, so the
    // withdrawal is as complete as the consent that granted it.
    ph.opt_out_capturing?.();
    ph.reset?.();
  }
  // No active record → anonymous default (persistence:'memory'); leave PostHog as initialized.
}
