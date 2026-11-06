/**
 * @file install-banner-state.ts
 * @description Tiny shared store holding which bottom-edge cards are ACTUALLY on screen
 * right now, so they take turns instead of overlapping: the cookie banner first (consent),
 * then the install banner, then the notifications "Stay updated!" prompt.
 * - `AppInstallBanner` publishes its real visibility (it only shows after a
 *   `beforeinstallprompt` event on Android, after a delay on iOS, never when the App mode
 *   setting is off or it was snoozed) and waits while the cookie banner is showing;
 * - `CookieBanner` publishes whether it is showing (a tracker and no decision yet);
 * - `NotificationPrompt` waits while either is showing.
 * No card mounted means "not showing". Export-safe (no DOM access at import time).
 */
import { useSyncExternalStore } from "react";

let installShowing = false;
let cookieShowing = false;
const listeners = new Set<() => void>();

const emit = () => {
  listeners.forEach((listener) => { listener(); });
};

/** Called by the install banner: true while its card is rendered, false when it hides or unmounts. */
export function setInstallBannerShowing(next: boolean): void {
  if (installShowing === next) return;
  installShowing = next;
  emit();
}

/** Called by the cookie banner: true while it is rendered, false when it hides or unmounts. */
export function setCookieBannerShowing(next: boolean): void {
  if (cookieShowing === next) return;
  cookieShowing = next;
  emit();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** True while the install banner is visible. */
export function useInstallBannerShowing(): boolean {
  return useSyncExternalStore(subscribe, () => installShowing, () => false);
}

/** True while the cookie banner is visible. */
export function useCookieBannerShowing(): boolean {
  return useSyncExternalStore(subscribe, () => cookieShowing, () => false);
}
