import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NOTIFICATION_BANNER_DONE_KEY, NOTIFICATION_OPTED_OUT_KEY, PUSH_SUBSCRIPTION_CHANGED, REGISTER_ATTEMPT_TIMEOUT_MS, REGISTER_RETRY_DELAYS_MS, appPushState, isIosNonStandalone, usePushNotifications } from "../use-push-notifications";
import { applicationServerKey, type AttendeeApi } from "@/lib/public/attendee-api";

const backend = { url: "https://abcdefghijklmnopqrst.supabase.co", anonKey: "sb_publishable_anon" };
const publicKey = "B" + "A".repeat(86);

interface FakeSubscription {
  endpoint: string;
  options?: { applicationServerKey: ArrayBuffer | null };
  toJSON: () => { endpoint: string; keys: { p256dh: string; auth: string } };
  unsubscribe: () => Promise<boolean>;
}

function installBrowser(permission: NotificationPermission, existing: FakeSubscription | null = null, answer: NotificationPermission = permission) {
  // What pushManager.subscribe() hands out: always a fresh subscription.
  const subscription: FakeSubscription = {
    endpoint: "https://push.example/new",
    toJSON: () => ({ endpoint: "https://push.example/new", keys: { p256dh: "p", auth: "a" } }),
    unsubscribe: vi.fn(async () => true),
  };
  let current: FakeSubscription | null = existing;
  const pushManager = {
    getSubscription: vi.fn(async () => current),
    subscribe: vi.fn(async () => { current = subscription; return subscription; }),
  };
  const requestPermission = vi.fn(async () => answer);
  Object.defineProperty(window, "Notification", { configurable: true, value: { permission, requestPermission } });
  Object.defineProperty(window, "PushManager", { configurable: true, value: function PushManager() { /* marker */ } });
  const swListeners: ((e: MessageEvent) => void)[] = [];
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: {
      ready: Promise.resolve({ pushManager }),
      addEventListener: (_type: string, fn: (e: MessageEvent) => void) => { swListeners.push(fn); },
      removeEventListener: (_type: string, fn: (e: MessageEvent) => void) => { swListeners.splice(swListeners.indexOf(fn), 1); },
    },
  });
  window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia;
  return { pushManager, requestPermission, subscription, swListeners };
}

function fakeApi(): AttendeeApi & { registerPushSubscription: ReturnType<typeof vi.fn>; removePushSubscription: ReturnType<typeof vi.fn> } {
  return {
    session: null,
    ensureSession: vi.fn(),
    onSessionChange: vi.fn(() => () => undefined),
    registerPushSubscription: vi.fn(async () => "anon-1"),
    removePushSubscription: vi.fn(async () => undefined),
  } as unknown as AttendeeApi & { registerPushSubscription: ReturnType<typeof vi.fn>; removePushSubscription: ReturnType<typeof vi.fn> };
}

// Browser globals the tests override (installBrowser, user agents, visibility). Each test starts from the
// environment's own and gives it back, so no test depends on what an earlier one left behind.
const OVERRIDDEN: [object, string][] = [
  [window, "Notification"], [window, "PushManager"], [window, "matchMedia"],
  [navigator, "serviceWorker"], [navigator, "userAgent"], [document, "visibilityState"],
];
let originals: [object, string, PropertyDescriptor | undefined][] = [];
beforeEach(() => {
  localStorage.clear();
  originals = OVERRIDDEN.map(([target, key]) => [target, key, Object.getOwnPropertyDescriptor(target, key)]);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  for (const [target, key, descriptor] of originals) {
    if (descriptor) Object.defineProperty(target, key, descriptor);
    else Reflect.deleteProperty(target, key);
  }
});

describe("usePushNotifications", () => {
  it("prompts on the first visit and enables: permission → subscribe → register under the attendee session", async () => {
    const { pushManager, requestPermission } = installBrowser("default", null, "granted");
    const api = fakeApi();
    const { result } = renderHook(() => usePushNotifications({ backend, publicKey, api }));
    await waitFor(() => { expect(result.current.shouldPrompt).toBe(true); });
    expect(result.current.registered).toBe(false);

    await act(async () => { await result.current.enable(); });
    expect(result.current.registered).toBe(true);
    expect(requestPermission).toHaveBeenCalled();
    expect(pushManager.subscribe).toHaveBeenCalledWith(expect.objectContaining({ userVisibleOnly: true }));
    const key = (pushManager.subscribe.mock.calls[0] as unknown as [{ applicationServerKey: Uint8Array }])[0].applicationServerKey;
    expect(key[0]).toBe(4);
    expect(api.registerPushSubscription).toHaveBeenCalledWith({ endpoint: "https://push.example/new", keys: { p256dh: "p", auth: "a" }, pushPublicKey: publicKey }, navigator.userAgent);
    expect(result.current.state).toBe("granted");
    expect(result.current.outcome).toBe("enabled");
    expect(result.current.shouldPrompt).toBe(false);
    expect(localStorage.getItem(NOTIFICATION_BANNER_DONE_KEY)).toBe("true");
  });

  it("'Not now' hides the banner for good without asking the browser", async () => {
    const { requestPermission } = installBrowser("default");
    const { result } = renderHook(() => usePushNotifications({ backend, publicKey, api: fakeApi() }));
    await waitFor(() => { expect(result.current.shouldPrompt).toBe(true); });
    act(() => { result.current.dismiss(); });
    expect(result.current.shouldPrompt).toBe(false);
    expect(requestPermission).not.toHaveBeenCalled();
    expect(localStorage.getItem(NOTIFICATION_BANNER_DONE_KEY)).toBe("true");
  });

  it("reports a blocked browser permission", async () => {
    installBrowser("denied");
    const { result } = renderHook(() => usePushNotifications({ backend, publicKey, api: fakeApi() }));
    await waitFor(() => { expect(result.current.state).toBe("denied"); });
    expect(result.current.shouldPrompt).toBe(false);
    await act(async () => { await result.current.enable(); });
    expect(result.current.outcome).toBe("blocked");
    expect(result.current.registered).toBe(false);
  });

  it("is not registered when the backend refuses the subscription", async () => {
    installBrowser("default", null, "granted");
    const api = fakeApi();
    api.registerPushSubscription.mockRejectedValueOnce(new Error("offline"));
    const { result } = renderHook(() => usePushNotifications({ backend, publicKey, api }));
    await waitFor(() => { expect(result.current.shouldPrompt).toBe(true); });
    await act(async () => { await result.current.enable(); });
    expect(result.current.outcome).toBe("failed");
    expect(result.current.registered).toBe(false);
  });

  it("disables: opt-out flag, backend row removed, browser subscription dropped; the flag wins over the browser permission", async () => {
    const existing: FakeSubscription = { endpoint: "https://push.example/old", toJSON: () => ({ endpoint: "https://push.example/old", keys: { p256dh: "p", auth: "a" } }), unsubscribe: vi.fn(async () => true) };
    installBrowser("granted", existing);
    const api = fakeApi();
    const { result } = renderHook(() => usePushNotifications({ backend, publicKey, api }));
    await waitFor(() => { expect(result.current.state).toBe("granted"); });
    // Mount refreshes the registration of an existing subscription.
    await waitFor(() => { expect(api.registerPushSubscription).toHaveBeenCalled(); });
    // App start with notifications on: registered → bookmark sync may start.
    await waitFor(() => { expect(result.current.registered).toBe(true); });

    await act(async () => { await result.current.disable(); });
    expect(result.current.registered).toBe(false);
    expect(api.removePushSubscription).toHaveBeenCalledWith("https://push.example/old");
    expect(existing.unsubscribe).toHaveBeenCalled();
    expect(result.current.state).toBe("default");
    expect(result.current.outcome).toBe("disabled");
    expect(localStorage.getItem(NOTIFICATION_OPTED_OUT_KEY)).toBe("true");
    expect(appPushState()).toBe("default");
  });

  it("replaces a subscription made with a regenerated (old) push key instead of re-registering it", async () => {
    const oldKey = new Uint8Array([4, 9, 9, 9]).buffer;
    const existing: FakeSubscription = {
      endpoint: "https://fcm.googleapis.com/fcm/send/old",
      options: { applicationServerKey: oldKey },
      toJSON: () => ({ endpoint: "https://fcm.googleapis.com/fcm/send/old", keys: { p256dh: "p", auth: "a" } }),
      unsubscribe: vi.fn(async () => true),
    };
    const { pushManager } = installBrowser("granted", existing);
    const api = fakeApi();
    renderHook(() => usePushNotifications({ backend, publicKey, api }));
    await waitFor(() => { expect(api.registerPushSubscription).toHaveBeenCalled(); });
    expect(api.removePushSubscription).toHaveBeenCalledWith("https://fcm.googleapis.com/fcm/send/old");
    expect(existing.unsubscribe).toHaveBeenCalled();
    expect(pushManager.subscribe).toHaveBeenCalledTimes(1);
    const key = (pushManager.subscribe.mock.calls[0] as unknown as [{ applicationServerKey: Uint8Array }])[0].applicationServerKey;
    expect(key[0]).toBe(4);
    expect(key).toHaveLength(65);
    // Only the NEW subscription is registered; the old endpoint never is.
    expect(api.registerPushSubscription).toHaveBeenCalledTimes(1);
    expect(api.registerPushSubscription).toHaveBeenCalledWith({ endpoint: "https://push.example/new", keys: { p256dh: "p", auth: "a" }, pushPublicKey: publicKey }, navigator.userAgent);
  });

  it("keeps and refreshes a subscription made with the current push key", async () => {
    const currentKey = applicationServerKey(publicKey).buffer;
    const existing: FakeSubscription = {
      endpoint: "https://fcm.googleapis.com/fcm/send/current",
      options: { applicationServerKey: currentKey },
      toJSON: () => ({ endpoint: "https://fcm.googleapis.com/fcm/send/current", keys: { p256dh: "p", auth: "a" } }),
      unsubscribe: vi.fn(async () => true),
    };
    const { pushManager } = installBrowser("granted", existing);
    const api = fakeApi();
    renderHook(() => usePushNotifications({ backend, publicKey, api }));
    await waitFor(() => { expect(api.registerPushSubscription).toHaveBeenCalled(); });
    expect(pushManager.subscribe).not.toHaveBeenCalled();
    expect(existing.unsubscribe).not.toHaveBeenCalled();
    expect(api.removePushSubscription).not.toHaveBeenCalled();
    expect(api.registerPushSubscription).toHaveBeenCalledWith({ endpoint: "https://fcm.googleapis.com/fcm/send/current", keys: { p256dh: "p", auth: "a" }, pushPublicKey: publicKey }, navigator.userAgent);
  });

  it("enable() also replaces an old-key subscription", async () => {
    const existing: FakeSubscription = {
      endpoint: "https://fcm.googleapis.com/fcm/send/old",
      options: { applicationServerKey: new Uint8Array([4, 1]).buffer },
      toJSON: () => ({ endpoint: "https://fcm.googleapis.com/fcm/send/old", keys: { p256dh: "p", auth: "a" } }),
      unsubscribe: vi.fn(async () => true),
    };
    const { pushManager } = installBrowser("default", existing, "granted");
    const api = fakeApi();
    const { result } = renderHook(() => usePushNotifications({ backend, publicKey, api }));
    await waitFor(() => { expect(result.current.shouldPrompt).toBe(true); });
    await act(async () => { await result.current.enable(); });
    expect(existing.unsubscribe).toHaveBeenCalled();
    expect(pushManager.subscribe).toHaveBeenCalledTimes(1);
    expect(api.registerPushSubscription).toHaveBeenCalledWith({ endpoint: "https://push.example/new", keys: { p256dh: "p", auth: "a" }, pushPublicKey: publicKey }, navigator.userAgent);
  });

  it("never prompts in Safari on iPhone and explains on enable (push needs the installed app)", async () => {
    installBrowser("default");
    Object.defineProperty(navigator, "userAgent", { configurable: true, value: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1" });
    const { result } = renderHook(() => usePushNotifications({ backend, publicKey, api: fakeApi() }));
    await waitFor(() => { expect(result.current.isIosNonStandalone).toBe(true); });
    expect(result.current.shouldPrompt).toBe(false);
    await act(async () => { await result.current.enable(); });
    expect(result.current.outcome).toBe("install_first");
    expect(isIosNonStandalone({ userAgent: "iPhone", standalone: true }, false)).toBe(false);
    expect(isIosNonStandalone({ userAgent: "Macintosh", maxTouchPoints: 5 }, false)).toBe(true);
  });

  describe("identity changes (attendee accounts)", () => {
    const ACCOUNT_TOKEN = "h." + btoa(JSON.stringify({ is_anonymous: false })).replace(/=+$/, "") + ".s";
    const ANON_TOKEN = "h." + btoa(JSON.stringify({ is_anonymous: true })).replace(/=+$/, "") + ".s";
    type Listener = (next: { userId: string; accessToken: string } | null, previous: unknown) => void;
    function switchingApi() {
      const listeners: Listener[] = [];
      const state = {
        session: { userId: "anon-1", accessToken: ANON_TOKEN } as { userId: string; accessToken: string } | null,
        // A registration's request can be held open to sign in while it runs.
        hold: null as Promise<void> | null,
      };
      const api = {
        get session() { return state.session; },
        ensureSession: vi.fn(),
        onSessionChange: vi.fn((listener: Listener) => { listeners.push(listener); return () => undefined; }),
        // Like the real client: resolves with the user it registered AS (the session when the request went out).
        registerPushSubscription: vi.fn(async () => {
          const as = state.session?.userId ?? "anon-new";
          if (state.hold) await state.hold;
          return as;
        }),
        removePushSubscription: vi.fn(async () => undefined),
      };
      const signIn = (next: { userId: string; accessToken: string } | null) => {
        const previous = state.session;
        state.session = next;
        for (const listener of listeners) listener(next, previous);
      };
      return { api: api as unknown as AttendeeApi & typeof api, signIn, state };
    }

    it("registers again when an account signs in WHILE a registration runs (it went out as the anonymous attendee) (SEC-APP-3)", async () => {
      const existing: FakeSubscription = { endpoint: "https://push.example/old", toJSON: () => ({ endpoint: "https://push.example/old", keys: { p256dh: "p", auth: "a" } }), unsubscribe: vi.fn(async () => true) };
      installBrowser("granted", existing);
      const { api, signIn, state } = switchingApi();
      let release: () => void = () => undefined;
      state.hold = new Promise<void>((resolve) => { release = resolve; });
      const { result } = renderHook(() => usePushNotifications({ backend, publicKey, api }));
      await waitFor(() => { expect(api.registerPushSubscription).toHaveBeenCalledTimes(1); });
      // The sign-in link verifies while the app-start registration is still in flight.
      act(() => { signIn({ userId: "acc-1", accessToken: ACCOUNT_TOKEN }); });
      state.hold = null;
      await act(async () => { release(); await Promise.resolve(); });
      await waitFor(() => { expect(api.registerPushSubscription).toHaveBeenCalledTimes(2); });
      await expect(api.registerPushSubscription.mock.results[1]?.value).resolves.toBe("acc-1");
      expect(result.current.registered).toBe(true);
      // Registered as the account now: a token refresh of the same account registers nothing more.
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      act(() => { signIn({ userId: "acc-1", accessToken: ACCOUNT_TOKEN + "x" }); });
      // Everything the refresh could trigger has run (microtasks and any timer up to 5 s): still two.
      await act(async () => { await vi.advanceTimersByTimeAsync(5_000); });
      expect(api.registerPushSubscription).toHaveBeenCalledTimes(2);
    });

    it("registers the subscription again under the account that signed in", async () => {
      const existing: FakeSubscription = { endpoint: "https://push.example/old", toJSON: () => ({ endpoint: "https://push.example/old", keys: { p256dh: "p", auth: "a" } }), unsubscribe: vi.fn(async () => true) };
      installBrowser("granted", existing);
      const { api, signIn } = switchingApi();
      const { result } = renderHook(() => usePushNotifications({ backend, publicKey, api }));
      await waitFor(() => { expect(result.current.registered).toBe(true); });
      expect(api.registerPushSubscription).toHaveBeenCalledTimes(1);
      act(() => { signIn({ userId: "acc-1", accessToken: ACCOUNT_TOKEN }); });
      await waitFor(() => { expect(api.registerPushSubscription).toHaveBeenCalledTimes(2); });
      // The same identity again (a token refresh) does not register twice.
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      act(() => { signIn({ userId: "acc-1", accessToken: ACCOUNT_TOKEN + "x" }); });
      // Everything the refresh could trigger has run (microtasks and any timer up to 5 s): still two.
      await act(async () => { await vi.advanceTimersByTimeAsync(5_000); });
      expect(api.registerPushSubscription).toHaveBeenCalledTimes(2);
    });

    it("offers notifications again on a device where they are off, once an account signs in", async () => {
      Object.defineProperty(navigator, "userAgent", { configurable: true, value: "Mozilla/5.0 (X11; Linux x86_64) Chrome/130.0" });
      installBrowser("default");
      localStorage.setItem(NOTIFICATION_BANNER_DONE_KEY, "true");
      const { api, signIn } = switchingApi();
      const { result } = renderHook(() => usePushNotifications({ backend, publicKey, api }));
      await waitFor(() => { expect(result.current.state).toBe("default"); });
      expect(result.current.shouldPrompt).toBe(false);
      // Back to an anonymous attendee: no prompt.
      act(() => { signIn({ userId: "anon-2", accessToken: ANON_TOKEN }); });
      expect(result.current.shouldPrompt).toBe(false);
      act(() => { signIn({ userId: "acc-1", accessToken: ACCOUNT_TOKEN }); });
      expect(result.current.shouldPrompt).toBe(true);
      expect(api.registerPushSubscription).not.toHaveBeenCalled();
    });
  });
});

describe("usePushNotifications: this visit's registration (retries)", () => {
  const currentKey = () => applicationServerKey(publicKey).buffer;
  const existing = (): FakeSubscription => ({
    endpoint: "https://fcm.googleapis.com/fcm/send/current",
    options: { applicationServerKey: currentKey() },
    toJSON: () => ({ endpoint: "https://fcm.googleapis.com/fcm/send/current", keys: { p256dh: "p", auth: "a" } }),
    unsubscribe: vi.fn(async () => true),
  });
  const flush = async (ms = 0) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };
  let visibility: DocumentVisibilityState = "visible";
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    visibility = "visible";
    Object.defineProperty(navigator, "userAgent", { configurable: true, value: "Mozilla/5.0 (Linux; Android 14) Chrome/130 Mobile" });
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => visibility });
  });
  afterEach(() => {
    vi.useRealTimers();
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
  });

  it("retries a failed app-start registration after 30 s, 2 min and 10 min, then stops", async () => {
    installBrowser("granted", existing());
    const api = fakeApi();
    api.registerPushSubscription.mockRejectedValue(new Error("offline"));
    const { result } = renderHook(() => usePushNotifications({ backend, publicKey, api }));
    await flush();
    expect(api.registerPushSubscription).toHaveBeenCalledTimes(1);
    expect(result.current.registration).toBe("failed");
    expect(result.current.registered).toBe(false);
    await flush(29_000);
    expect(api.registerPushSubscription).toHaveBeenCalledTimes(1);
    await flush(1_000);
    expect(api.registerPushSubscription).toHaveBeenCalledTimes(2);
    await flush(REGISTER_RETRY_DELAYS_MS[1]);
    expect(api.registerPushSubscription).toHaveBeenCalledTimes(3);
    await flush(REGISTER_RETRY_DELAYS_MS[2]);
    expect(api.registerPushSubscription).toHaveBeenCalledTimes(4);
    // Schedule used up: no loop.
    await flush(60 * 60_000);
    expect(api.registerPushSubscription).toHaveBeenCalledTimes(4);
    expect(result.current.registration).toBe("failed");
  });

  it("is pending during an attempt and registered once a retry succeeds (bookmark sync may start)", async () => {
    installBrowser("granted", existing());
    const api = fakeApi();
    api.registerPushSubscription.mockRejectedValueOnce(new Error("offline"));
    const { result } = renderHook(() => usePushNotifications({ backend, publicKey, api }));
    expect(result.current.registration).toBe("pending");
    await flush();
    expect(result.current.registration).toBe("failed");
    await flush(REGISTER_RETRY_DELAYS_MS[0]);
    expect(result.current.registration).toBe("registered");
    expect(result.current.registered).toBe(true);
    // Registered: no more attempts, not even on triggers.
    act(() => { window.dispatchEvent(new Event("online")); });
    await flush(60 * 60_000);
    expect(api.registerPushSubscription).toHaveBeenCalledTimes(2);
  });

  it("retries at once when the device comes back online or the app returns to the foreground", async () => {
    installBrowser("granted", existing());
    const api = fakeApi();
    api.registerPushSubscription.mockRejectedValueOnce(new Error("offline")).mockRejectedValueOnce(new Error("offline"));
    const { result } = renderHook(() => usePushNotifications({ backend, publicKey, api }));
    await flush();
    act(() => { window.dispatchEvent(new Event("online")); });
    await flush();
    expect(api.registerPushSubscription).toHaveBeenCalledTimes(2);
    visibility = "hidden";
    act(() => { document.dispatchEvent(new Event("visibilitychange")); });
    await flush();
    expect(api.registerPushSubscription).toHaveBeenCalledTimes(2);
    visibility = "visible";
    act(() => { document.dispatchEvent(new Event("visibilitychange")); });
    await flush();
    expect(api.registerPushSubscription).toHaveBeenCalledTimes(3);
    expect(result.current.registration).toBe("registered");
  });

  it("re-registers when the service worker reports a replaced subscription", async () => {
    const { swListeners } = installBrowser("granted", existing());
    const api = fakeApi();
    const { result } = renderHook(() => usePushNotifications({ backend, publicKey, api }));
    await flush();
    expect(result.current.registration).toBe("registered");
    act(() => { swListeners.forEach((fn) => { fn({ data: { type: PUSH_SUBSCRIPTION_CHANGED } } as MessageEvent); }); });
    await flush();
    expect(api.registerPushSubscription).toHaveBeenCalledTimes(2);
    act(() => { swListeners.forEach((fn) => { fn({ data: { type: "OTHER" } } as MessageEvent); }); });
    await flush();
    expect(api.registerPushSubscription).toHaveBeenCalledTimes(2);
  });

  it("gives up an attempt that never answers (no service worker) instead of staying pending", async () => {
    installBrowser("granted", existing());
    Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { ready: new Promise(() => undefined) } });
    const { result } = renderHook(() => usePushNotifications({ backend, publicKey, api: fakeApi() }));
    await flush();
    expect(result.current.registration).toBe("pending");
    await flush(REGISTER_ATTEMPT_TIMEOUT_MS);
    expect(result.current.registration).toBe("failed");
  });

  it("never retries while opted out or without permission, and stops on disable and on unmount", async () => {
    installBrowser("default");
    const api = fakeApi();
    const off = renderHook(() => usePushNotifications({ backend, publicKey, api }));
    await flush();
    act(() => { window.dispatchEvent(new Event("online")); });
    await flush(60 * 60_000);
    expect(api.registerPushSubscription).not.toHaveBeenCalled();
    expect(off.result.current.registration).toBe("off");
    off.unmount();

    installBrowser("granted", existing());
    api.registerPushSubscription.mockRejectedValue(new Error("offline"));
    const { result, unmount } = renderHook(() => usePushNotifications({ backend, publicKey, api }));
    await flush();
    expect(api.registerPushSubscription).toHaveBeenCalledTimes(1);
    await act(async () => { await result.current.disable(); });
    expect(result.current.registration).toBe("off");
    await flush(60 * 60_000);
    act(() => { window.dispatchEvent(new Event("online")); });
    await flush();
    expect(api.registerPushSubscription).toHaveBeenCalledTimes(1);
    unmount();

    localStorage.clear();
    const again = renderHook(() => usePushNotifications({ backend, publicKey, api }));
    await flush();
    expect(api.registerPushSubscription).toHaveBeenCalledTimes(2);
    again.unmount();
    await flush(60 * 60_000);
    expect(api.registerPushSubscription).toHaveBeenCalledTimes(2);
  });

  it("an enable whose registration fails keeps retrying during the visit", async () => {
    installBrowser("default", null, "granted");
    const notification = window.Notification as unknown as { permission: NotificationPermission; requestPermission: () => Promise<NotificationPermission> };
    notification.requestPermission = vi.fn(async () => { notification.permission = "granted"; return "granted" as const; });
    const api = fakeApi();
    api.registerPushSubscription.mockRejectedValueOnce(new Error("offline"));
    const { result } = renderHook(() => usePushNotifications({ backend, publicKey, api }));
    await flush();
    await act(async () => { await result.current.enable(); });
    expect(result.current.outcome).toBe("failed");
    expect(result.current.registration).toBe("failed");
    await flush(REGISTER_RETRY_DELAYS_MS[0]);
    expect(result.current.registration).toBe("registered");
  });
});
