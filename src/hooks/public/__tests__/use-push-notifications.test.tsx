import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NOTIFICATION_BANNER_DONE_KEY, NOTIFICATION_OPTED_OUT_KEY, appPushState, isIosNonStandalone, usePushNotifications } from "../use-push-notifications";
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
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { ready: Promise.resolve({ pushManager }) } });
  window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia;
  return { pushManager, requestPermission, subscription };
}

function fakeApi(): AttendeeApi & { registerPushSubscription: ReturnType<typeof vi.fn>; removePushSubscription: ReturnType<typeof vi.fn> } {
  return {
    session: null,
    ensureSession: vi.fn(),
    registerPushSubscription: vi.fn(async () => undefined),
    removePushSubscription: vi.fn(async () => undefined),
  } as unknown as AttendeeApi & { registerPushSubscription: ReturnType<typeof vi.fn>; removePushSubscription: ReturnType<typeof vi.fn> };
}

beforeEach(() => {
  localStorage.clear();
});
afterEach(() => {
  vi.restoreAllMocks();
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
});
