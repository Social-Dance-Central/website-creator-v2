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
 * so in Safari the banner stays hidden and the bell explains.
 *
 * Registration of this visit (`registration`): with notifications on, the app
 * re-registers its subscription on every start. A failed registration is retried
 * during the visit — after 30 s, 2 min and 10 min, then not again until a trigger —
 * and at once whenever the device comes back online, the app returns to the
 * foreground, or the service worker reports that the browser replaced the
 * subscription (PUSH_SUBSCRIPTION_CHANGED, sw.js `pushsubscriptionchange`). One
 * attempt at a time, each bounded by {@link REGISTER_ATTEMPT_TIMEOUT_MS}; nothing runs
 * while opted out, without permission or after unmount. `registered` (=
 * `registration === "registered"`) is what bookmark sync waits for; the in-app
 * reminder fallback reads the full status. When the attendee client's identity
 * changes (an attendee account signs in or out, Accounts plugin) the subscription
 * is registered again at once under the new one, so it follows the account; and a
 * device that has not turned notifications on yet shows the banner again once an
 * account signs in (rather too many notifications than too few). Export-safe.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { applicationServerKey, createAttendeeApi, isAnonymousSession, type AttendeeApi } from "@/lib/public/attendee-api";
import { readStorageString, removeStorageItem, writeStorageString } from "@/lib/storage";
import type { AppBackendPublic } from "@/lib/public/app-backend-public";

export const NOTIFICATION_BANNER_DONE_KEY = "notification-banner-done";
export const NOTIFICATION_OPTED_OUT_KEY = "notification-opted-out";

/** Waits between failed registrations of one visit; after the last one only a trigger retries. */
export const REGISTER_RETRY_DELAYS_MS: readonly number[] = [30_000, 120_000, 600_000];
/** One registration attempt gives up after this (a service worker that never becomes ready, a hung request). */
export const REGISTER_ATTEMPT_TIMEOUT_MS = 20_000;
/** The message sw.js posts to open windows after the browser replaced the push subscription. */
export const PUSH_SUBSCRIPTION_CHANGED = "PUSH_SUBSCRIPTION_CHANGED";

export type PushState = "unsupported" | "denied" | "granted" | "default";
export type PushOutcome = "enabled" | "disabled" | "blocked" | "failed" | "install_first";
/**
 * This visit's registration in the festival project: "off" (notifications not on here:
 * no permission, opted out, unsupported), "pending" (an attempt is running or about to),
 * "registered" (confirmed this visit), "failed" (the last attempt failed; a retry may be
 * scheduled).
 */
export type RegistrationStatus = "off" | "pending" | "registered" | "failed";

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

/** `promise`, or a rejection after `ms`. */
function withDeadline<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => { reject(new Error("registration timed out")); }, ms);
  });
  return Promise.race([promise, expired]).finally(() => { clearTimeout(timer); });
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
  /** This browser's subscription is registered in the festival project for this visit (= registration "registered"). */
  registered: boolean;
  /** This visit's registration status (see RegistrationStatus). */
  registration: RegistrationStatus;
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
  const [registration, setRegistrationState] = useState<RegistrationStatus>("off");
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

  // The visit's registration retries (see the file header).
  const registrationRef = useRef<RegistrationStatus>("off");
  const retry = useRef<{ index: number; timer: ReturnType<typeof setTimeout> | undefined; inFlight: boolean; alive: boolean; again: boolean }>({
    index: 0,
    timer: undefined,
    inFlight: false,
    alive: true,
    again: false,
  });
  // The attendee identity the subscription was last registered under (Accounts plugin: it changes on sign-in/out).
  const registeredAs = useRef<string | null>(null);
  const setRegistration = useCallback((value: RegistrationStatus) => {
    registrationRef.current = value;
    setRegistrationState(value);
  }, []);
  const stopRetries = useCallback(() => {
    clearTimeout(retry.current.timer);
    retry.current.timer = undefined;
    retry.current.index = 0;
  }, []);

  const api = useCallback((): AttendeeApi => {
    apiRef.current ??= createAttendeeApi(backendRef.current);
    return apiRef.current;
  }, []);

  /**
   * Subscribe (replacing an old-key subscription) and store it for this session. Resolves with the
   * user id it was registered AS, which may differ from the session when the attempt started or
   * ends (an account signed in meanwhile, SEC-APP-3). Throws on failure.
   */
  const subscribeAndRegister = useCallback(async (): Promise<string> => {
    const sw = await navigator.serviceWorker.ready;
    const subscription = await subscriptionForKey(sw, publicKeyRef.current, api);
    const json = subscription.toJSON();
    if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) throw new Error("subscription incomplete");
    return api().registerPushSubscription({ endpoint: json.endpoint, keys: { p256dh: json.keys.p256dh, auth: json.keys.auth }, pushPublicKey: publicKeyRef.current }, navigator.userAgent);
  }, [api]);

  /**
   * One registration attempt of this visit (app start, retry, trigger). Only while
   * notifications are on here; one at a time; a failure schedules the next retry until
   * the schedule is used up.
   */
  const attemptRegistration = useCallback(async (): Promise<void> => {
    const r = retry.current;
    // Read through a function: the flag changes while the attempt awaits (unmount).
    const isAlive = () => retry.current.alive;
    if (!r.alive || r.inFlight) return;
    if (appPushState() !== "granted") {
      stopRetries();
      setRegistration("off");
      return;
    }
    clearTimeout(r.timer);
    r.timer = undefined;
    r.inFlight = true;
    setRegistration("pending");
    try {
      const as = await withDeadline(subscribeAndRegister(), REGISTER_ATTEMPT_TIMEOUT_MS);
      // Who it was really registered as: comparing the session read NOW would miss a sign-in mid-attempt.
      registeredAs.current = as;
      if (!isAlive()) return;
      // Switched off while the attempt ran: the opt-out wins.
      if (appPushState() !== "granted") {
        setRegistration("off");
        return;
      }
      r.index = 0;
      setRegistration("registered");
    } catch {
      if (!isAlive()) return;
      if (appPushState() !== "granted") {
        setRegistration("off");
        return;
      }
      setRegistration("failed");
      const delay = REGISTER_RETRY_DELAYS_MS[r.index];
      if (delay !== undefined) {
        r.index += 1;
        r.timer = setTimeout(() => { void attemptRegistration(); }, delay);
      }
    } finally {
      r.inFlight = false;
    }
    // The identity changed while this attempt ran (an account signed in or out): register under the new one.
    if (r.again && isAlive()) {
      r.again = false;
      if (api().session?.userId !== registeredAs.current) {
        r.index = 0;
        void attemptRegistration();
      }
    }
  }, [api, setRegistration, stopRetries, subscribeAndRegister]);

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
    const r = retry.current;
    r.alive = true;
    const current = appPushState();
    setState(current);
    setBannerDone(readFlag(NOTIFICATION_BANNER_DONE_KEY));
    setIosWeb(isIosNonStandalone(navigator as Navigator & { standalone?: boolean }, window.matchMedia("(display-mode: standalone)").matches));
    // Already subscribed: refresh the registration (new session after a reinstall, last_seen_at).
    // Permission without a subscription (storage cleared), or a subscription made with a
    // push key the site has since regenerated: subscribe again silently.
    if (current === "granted") void attemptRegistration();

    /** A trigger: retry at once (with a fresh schedule) while this visit is not registered. */
    const trigger = () => {
      const status = registrationRef.current;
      if (status === "registered" || status === "pending") return;
      if (appPushState() !== "granted") return;
      r.index = 0;
      void attemptRegistration();
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") trigger();
    };
    // The browser replaced the subscription (sw.js pushsubscriptionchange): register the new one now.
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: unknown } | null;
      if (data?.type !== PUSH_SUBSCRIPTION_CHANGED || appPushState() !== "granted" || r.inFlight) return;
      r.index = 0;
      void attemptRegistration();
    };
    window.addEventListener("online", trigger);
    document.addEventListener("visibilitychange", onVisible);
    // Optional on purpose: some browsers (and older embedded views) expose no container or no events.
    const sw = (navigator as { serviceWorker?: Partial<ServiceWorkerContainer> }).serviceWorker;
    sw?.addEventListener?.("message", onMessage);
    // Another identity (an attendee account signed in or out): register this device under it at
    // once, and offer notifications again where they are not on yet once an account signed in
    // (rather too many notifications than too few).
    const offSession = api().onSessionChange((next) => {
      const status = appPushState();
      if (status === "granted") {
        if (next && next.userId === registeredAs.current) return;
        if (r.inFlight) {
          r.again = true;
          return;
        }
        r.index = 0;
        void attemptRegistration();
        return;
      }
      if (status === "default" && next && !isAnonymousSession(next)) {
        writeFlag(NOTIFICATION_BANNER_DONE_KEY, false);
        setBannerDone(false);
      }
    });
    return () => {
      offSession();
      r.alive = false;
      clearTimeout(r.timer);
      r.timer = undefined;
      window.removeEventListener("online", trigger);
      document.removeEventListener("visibilitychange", onVisible);
      sw?.removeEventListener?.("message", onMessage);
    };
  }, [api, attemptRegistration]);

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
      stopRetries();
      setRegistration("pending");
      registeredAs.current = await subscribeAndRegister();
      setState("granted");
      setRegistration("registered");
      setOutcome("enabled");
    } catch {
      setState(appPushState());
      setOutcome("failed");
      // Permission is there but the registration failed: the visit's retries take over.
      if (appPushState() === "granted") {
        setRegistration("failed");
        retry.current.index = 0;
        clearTimeout(retry.current.timer);
        const delay = REGISTER_RETRY_DELAYS_MS[0];
        if (delay !== undefined) {
          retry.current.index = 1;
          retry.current.timer = setTimeout(() => { void attemptRegistration(); }, delay);
        }
      } else {
        setRegistration("off");
      }
    } finally {
      updateBusy(false);
    }
  }, [attemptRegistration, guard, iosWeb, setRegistration, stopRetries, subscribeAndRegister, updateBusy]);

  const disable = useCallback(async () => {
    if (!guard()) return;
    writeFlag(NOTIFICATION_OPTED_OUT_KEY, true);
    stopRetries();
    setState("default");
    setRegistration("off");
    updateBusy(true);
    try {
      const sw = await navigator.serviceWorker.ready;
      const subscription = await sw.pushManager.getSubscription();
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
  }, [api, guard, setRegistration, stopRetries, updateBusy]);

  const dismiss = useCallback(() => {
    writeFlag(NOTIFICATION_BANNER_DONE_KEY, true);
    setBannerDone(true);
  }, []);

  return {
    state,
    shouldPrompt: state === "default" && !bannerDone && !iosWeb,
    isIosNonStandalone: iosWeb,
    registered: registration === "registered",
    registration,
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
