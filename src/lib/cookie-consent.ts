/**
 * @file cookie-consent.ts
 * @description Shared consent state for the cookie banner + "Manage Cookies" dialog and the
 * PostHog integration. Consent is persisted in localStorage (remembering a preference is
 * "strictly necessary"). PostHog runs cookieless/anonymous by default and only upgrades to
 * cookie-based tracking once the visitor explicitly consents.
 *
 * Capture model: anonymous (no cookie_preferences record) → identified (analytics:true) →
 * off (analytics:false, explicit opt-out via the footer dialog).
 */

import { z } from "zod";
import { getStorageItem, setStorageItem } from "@/lib/storage";

/** Explicit preferences written by the footer "Manage Cookies" dialog / banner Accept. */
export const STORAGE_KEY = "cookie_preferences";
/** Records that the first-visit banner was shown, so it does not reappear after Dismiss. */
export const BANNER_SEEN_KEY = "cookie_banner_seen";

export const cookiePrefsSchema = z.object({
  essential: z.boolean(),
  analytics: z.boolean(),
  marketing: z.boolean(),
  savedAt: z.string(),
});

export type CookiePreferences = z.infer<typeof cookiePrefsSchema>;

const bannerSeenSchema = z.object({ seenAt: z.string() });

/** Minimal shape of the PostHog global we call into. */
interface PosthogLike {
  set_config?: (config: Record<string, unknown>) => void;
  opt_in_capturing?: () => void;
  opt_out_capturing?: () => void;
}

/** Returns the PostHog global if the (exported) page loaded it, else undefined.
 *  Undefined in the editor preview — which keeps all consent side effects export-only. */
export function getPosthog(): PosthogLike | undefined {
  if (typeof window === "undefined") return undefined;
  return (window as unknown as { posthog?: PosthogLike }).posthog;
}

export function getCookiePreferences(): CookiePreferences | null {
  return getStorageItem<CookiePreferences>(STORAGE_KEY, cookiePrefsSchema);
}

export function saveCookiePreferences(prefs: CookiePreferences): void {
  setStorageItem(STORAGE_KEY, prefs);
}

export function hasBannerBeenSeen(): boolean {
  return getStorageItem(BANNER_SEEN_KEY, bannerSeenSchema) !== null;
}

export function markBannerSeen(now: string): void {
  setStorageItem(BANNER_SEEN_KEY, { seenAt: now });
}

/**
 * Push the current stored decision into PostHog. Called on mount and after the visitor
 * changes their choice. No-op when PostHog is absent (editor preview / analytics disabled).
 */
export function applyPosthogConsent(): void {
  const ph = getPosthog();
  if (!ph) return;
  const prefs = getCookiePreferences();
  if (prefs?.analytics === true) {
    ph.set_config?.({ persistence: "localStorage+cookie" });
    ph.opt_in_capturing?.();
  } else if (prefs?.analytics === false) {
    ph.opt_out_capturing?.();
  }
  // No record → anonymous default (persistence:'memory'); leave PostHog as initialized.
}
