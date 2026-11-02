/**
 * @file install-banner-state.ts
 * @description Tiny shared store holding whether the install banner is ACTUALLY on
 * screen right now. `AppInstallBanner` publishes its real visibility (it only shows after
 * a `beforeinstallprompt` event on Android, after a delay on iOS, never when the App mode
 * setting is off or it was snoozed) and `NotificationPrompt` subscribes to it so the two
 * bottom-edge cards never overlap, without guessing the banner's state. No banner mounted
 * means "not showing". Export-safe (no DOM access at import time).
 */
import { useSyncExternalStore } from "react";

let showing = false;
const listeners = new Set<() => void>();

/** Called by the banner: true while its card is rendered, false when it hides or unmounts. */
export function setInstallBannerShowing(next: boolean): void {
  if (showing === next) return;
  showing = next;
  listeners.forEach((listener) => { listener(); });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** True while the install banner is visible. */
export function useInstallBannerShowing(): boolean {
  return useSyncExternalStore(subscribe, () => showing, () => false);
}
