/**
 * @file server/shared/sw-messages.ts
 * @description The `type` strings the app-mode service worker (`sw.js`, a JS template string in
 * `server/worker/services/pwa-assets.ts`) posts to open windows, and that the page
 * (`NotificationPopup`, `use-push-notifications`) matches on. Pure and dependency-free so the worker
 * template interpolates the SAME constants the page compares with (browser/export-safe: allow-listed
 * in `eslint.config.js`, listed in `EXPORT_MANIFEST.sharedRegistryFiles`). Old workers coexist with
 * new bundles, so these values never change; add new ones instead.
 * Parity: `src/lib/public/__tests__/sw-messages.parity.test.ts` runs the generated worker.
 */

/** A push arrived while the app was open: the popup shows it. */
export const SW_PUSH_RECEIVED = "PUSH_RECEIVED";
/** The attendee tapped a notification while the app was open: move to its page (and show an announcement). */
export const SW_NOTIFICATION_CLICK = "NOTIFICATION_CLICK";
/** The browser replaced or dropped the push subscription: register the new one now. */
export const SW_PUSH_SUBSCRIPTION_CHANGED = "PUSH_SUBSCRIPTION_CHANGED";
