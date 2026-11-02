/**
 * @file use-push-notifications.ts
 * @description The attendee side of the Notifications plugin, ported from the
 * original festival app's useNotifications: the app-level notification state
 * (browser permission combined with the attendee's own opt-out, because a
 * browser permission stays "granted" forever), enabling — permission prompt,
 * Web Push subscription with the site's VAPID public key, registration in the
 * festival project under an anonymous session — and disabling. A subscription
 * made with a push key the site has since regenerated is replaced, never
 * re-registered (it could not receive anything); every registration names the push
 * key it was made with (schema 9), so the app server can drop subscriptions left
 * behind by a key regeneration. Two localStorage
 * flags: the first-visit banner is done after any answer, and the opt-out set by
 * the bell. iPhones can only receive push from the installed (home-screen) app,
 * so in Safari the banner stays hidden and the bell explains. `registered` says
 * the subscription is stored for this session (what bookmark sync waits for).
 * Export-safe.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { applicationServerKey, createAttendeeApi, type AttendeeApi } from "@/lib/public/attendee-api";
import { readStorageString, removeStorageItem, writeStorageString } from "@/lib/storage";
import type { AppBackendPublic } from "@/lib/public/app-backend-public";

export const NOTIFICATION_BANNER_DONE_KEY = "notification-banner-done";
export const NOTIFICATION_OPTED_OUT_KEY = "notification-opted-out";

export type PushState = "unsupported" | "denied" | "granted" | "default";
export type PushOutcome = "enabled" | "disabled" | "blocked" | "failed" | "install_first";

function readFlag(key: string): boolean {
  return readStorageString(key) === "true";
}
function writeFlag(key: string, on: boolean): void {
  if (on) writeStorageString(key, "true");
  else removeStorageItem(key);
}

export function pushSupported(): boolean {
  return typeof window !== "undefined" && "Notification" in window && "serviceWorker" in navigator && "PushManager" in window;
}

export function isIosNonStandalone(nav: { userAgent: string; standalone?: boolean; maxTouchPoints?: number }, standaloneMedia: boolean): boolean {
  const ios = /iPhone|iPad|iPod/.test(nav.userAgent) || (/Macintosh/.test(nav.userAgent) && (nav.maxTouchPoints ?? 0) > 1);
  return ios && !(standaloneMedia || nav.standalone === true);
}

/** Browser permission filtered through the attendee's opt-out. */
export function appPushState(): PushState {
  if (!pushSupported()) return "unsupported";
  const permission = Notification.permission;
  if (permission === "denied") return "denied";
  if (permission === "granted") return readFlag(NOTIFICATION_OPTED_OUT_KEY) ? "default" : "granted";
  return "default";
}

/**
 * Was this subscription made with `key`? After "Regenerate push keys" the browser
 * still holds a subscription for the OLD key, which can never receive this site's
 * pushes. A browser that does not report the key keeps its subscription.
 */
export function subscribedWithKey(subscription: PushSubscription, key: Uint8Array): boolean {
  const current = (subscription as { options?: { applicationServerKey?: ArrayBuffer | null } }).options?.applicationServerKey;
  if (!current) return true;
  const bytes = new Uint8Array(current);
  return bytes.length === key.length && bytes.every((b, i) => b === key[i]);
}

/** This browser's subscription for the site's CURRENT push key; one made with an older key is replaced. */
async function subscriptionForKey(registration: ServiceWorkerRegistration, publicKey: string, api: () => AttendeeApi): Promise<PushSubscription> {
  const key = applicationServerKey(publicKey);
  const existing = await registration.pushManager.getSubscription();
  if (existing && subscribedWithKey(existing, key)) return existing;
  if (existing) {
    await api().removePushSubscription(existing.endpoint).catch(() => undefined);
    await existing.unsubscribe().catch(() => false);
  }
  return registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
}

export interface UsePushNotificationsOptions {
  backend: AppBackendPublic;
  /** The site's VAPID public key (Admin → App backend → Push keys). */
  publicKey: string;
  /** Test seam. */
  api?: AttendeeApi;
}

export interface PushNotifications {
  state: PushState;
  /** First visit, not yet answered, and the device can receive push. */
  shouldPrompt: boolean;
  isIosNonStandalone: boolean;
  /** This browser's subscription is registered in the festival project for this session (on app start or after enabling). */
  registered: boolean;
  busy: boolean;
  /** What the last enable/disable attempt ended in (for the UI's short message). */
  outcome: PushOutcome | null;
  enable: () => Promise<void>;
  disable: () => Promise<void>;
  dismiss: () => void;
  clearOutcome: () => void;
}

export function usePushNotifications({ backend, publicKey, api: apiProp }: UsePushNotificationsOptions): PushNotifications {
  // Decided after mount (hydration-safe): the prerendered HTML has no browser state.
  const [state, setState] = useState<PushState>("default");
  const [bannerDone, setBannerDone] = useState(true);
  const [iosWeb, setIosWeb] = useState(false);
  const [busy, setBusy] = useState(false);
  const [registered, setRegistered] = useState(false);
  const [outcome, setOutcome] = useState<PushOutcome | null>(null);
  const apiRef = useRef<AttendeeApi | null>(apiProp ?? null);
  const cooldown = useRef(false);
  // `busy` mirrored in a ref so guard() can read it without being re-created per render.
  const busyRef = useRef(false);
  // backend/publicKey are build-time constants of the page: callbacks read the latest
  // value through refs, so they stay stable and the mount effect really runs once.
  const backendRef = useRef(backend);
  const publicKeyRef = useRef(publicKey);
  useEffect(() => {
    backendRef.current = backend;
    publicKeyRef.current = publicKey;
  });

  const api = useCallback((): AttendeeApi => {
    apiRef.current ??= createAttendeeApi(backendRef.current);
    return apiRef.current;
  }, []);

  const updateBusy = useCallback((value: boolean) => {
    busyRef.current = value;
    setBusy(value);
  }, []);

  /** Ignore a second tap while an attempt is running and for 3 s after the last one. */
  const guard = useCallback((): boolean => {
    if (cooldown.current || busyRef.current) return false;
    cooldown.current = true;
    setTimeout(() => {
      cooldown.current = false;
    }, 3000);
    return true;
  }, []);

  useEffect(() => {
    const current = appPushState();
    setState(current);
    setBannerDone(readFlag(NOTIFICATION_BANNER_DONE_KEY));
    setIosWeb(isIosNonStandalone(navigator as Navigator & { standalone?: boolean }, window.matchMedia("(display-mode: standalone)").matches));
    if (current !== "granted") return;
    // Already subscribed: refresh the registration (new session after a reinstall, last_seen_at).
    // Permission without a subscription (storage cleared), or a subscription made with a
    // push key the site has since regenerated: subscribe again silently.
    let cancelled = false;
    void navigator.serviceWorker.ready
      .then(async (registration) => {
        if (cancelled) return;
        const subscription = await subscriptionForKey(registration, publicKeyRef.current, api);
        const json = subscription.toJSON();
        if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) return;
        await api().registerPushSubscription({ endpoint: json.endpoint, keys: { p256dh: json.keys.p256dh, auth: json.keys.auth }, pushPublicKey: publicKeyRef.current }, navigator.userAgent);
        setRegistered(true);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [api]);

  const enable = useCallback(async () => {
    if (!guard()) return;
    writeFlag(NOTIFICATION_BANNER_DONE_KEY, true);
    setBannerDone(true);
    if (iosWeb) {
      setOutcome("install_first");
      return;
    }
    if (!pushSupported()) {
      setState("unsupported");
      setOutcome("failed");
      return;
    }
    writeFlag(NOTIFICATION_OPTED_OUT_KEY, false);
    updateBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(appPushState());
        setOutcome(permission === "denied" ? "blocked" : "failed");
        return;
      }
      const registration = await navigator.serviceWorker.ready;
      const subscription = await subscriptionForKey(registration, publicKeyRef.current, api);
      const json = subscription.toJSON();
      if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) throw new Error("subscription incomplete");
      await api().registerPushSubscription({ endpoint: json.endpoint, keys: { p256dh: json.keys.p256dh, auth: json.keys.auth }, pushPublicKey: publicKeyRef.current }, navigator.userAgent);
      setState("granted");
      setRegistered(true);
      setOutcome("enabled");
    } catch {
      setState(appPushState());
      setOutcome("failed");
    } finally {
      updateBusy(false);
    }
  }, [api, guard, iosWeb, updateBusy]);

  const disable = useCallback(async () => {
    if (!guard()) return;
    writeFlag(NOTIFICATION_OPTED_OUT_KEY, true);
    setState("default");
    setRegistered(false);
    updateBusy(true);
    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        await api().removePushSubscription(subscription.endpoint).catch(() => undefined);
        await subscription.unsubscribe();
      }
      setOutcome("disabled");
    } catch {
      setOutcome("disabled");
    } finally {
      updateBusy(false);
    }
  }, [api, guard, updateBusy]);

  const dismiss = useCallback(() => {
    writeFlag(NOTIFICATION_BANNER_DONE_KEY, true);
    setBannerDone(true);
  }, []);

  return {
    state,
    shouldPrompt: state === "default" && !bannerDone && !iosWeb,
    isIosNonStandalone: iosWeb,
    registered,
    busy,
    outcome,
    enable,
    disable,
    dismiss,
    clearOutcome: () => {
      setOutcome(null);
    },
  };
}
