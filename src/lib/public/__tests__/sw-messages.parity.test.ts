// @vitest-environment node
/**
 * @file sw-messages.parity.test.ts
 * @description The generated service worker (`sw.js`, a JS template string in
 * `server/worker/services/pwa-assets.ts`) and the page speak a small message protocol
 * (`@shared/sw-messages`). Old workers coexist with new bundles, so the strings must never drift:
 *  - the worker really posts exactly the shared types (the generated source is evaluated, not read);
 *  - the page compares with the shared constants, not with its own literals;
 *  - the worker's hand-mirrored `keyBytes()` (base64url -> bytes) decodes the VAPID key the way the
 *    page's `applicationServerKey()` does, and refuses what `isVapidPublicKey` refuses by length.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { isVapidPublicKey } from "@shared/app-backend";
import { SW_NOTIFICATION_CLICK, SW_PUSH_RECEIVED, SW_PUSH_SUBSCRIPTION_CHANGED } from "@shared/sw-messages";
import { buildServiceWorker } from "../../../../server/worker/services/pwa-assets";
import { PUSH_SUBSCRIPTION_CHANGED } from "@/hooks/public/use-push-notifications";
import { applicationServerKey } from "../attendee-api";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
const UUID = "6f1c1f0e-9d2a-4a8e-8f4b-2c7f3a9d5e10";

type Handler = (event: Record<string, unknown>) => void;

function loadWorker(publicKey: string | undefined, posted: unknown[], subscribe: (options: { applicationServerKey: Uint8Array }) => Promise<unknown> = async () => ({})) {
  const listeners: Record<string, Handler> = {};
  const windows = [{ focus: () => Promise.resolve(), postMessage: (m: unknown) => posted.push(m) }];
  const self = {
    location: { origin: "https://app.test" },
    skipWaiting: () => undefined,
    clients: { claim: () => Promise.resolve(), matchAll: () => Promise.resolve(windows), openWindow: () => Promise.resolve(null) },
    registration: { showNotification: () => Promise.resolve(), pushManager: { getSubscription: () => Promise.resolve(null), subscribe } },
    addEventListener: (type: string, fn: Handler) => { listeners[type] = fn; },
  };
  // eslint-disable-next-line @typescript-eslint/no-implied-eval -- evaluating the generated worker source
  new Function("self", "caches", "fetch", "Response", "URL", "atob", buildServiceWorker("t", { appName: "BB26", publicKey }))(
    self, { open: () => Promise.resolve({ add: () => Promise.resolve() }), keys: () => Promise.resolve([]) }, () => Promise.reject(new Error("offline")), {}, URL, atob,
  );
  const fire = async (type: string, event: Record<string, unknown> = {}) => {
    let pending: Promise<unknown> | undefined;
    listeners[type]?.({ ...event, waitUntil: (p: Promise<unknown>) => { pending = p; } });
    await pending;
  };
  return { fire };
}

describe("sw.js <-> page message protocol", () => {
  it("the worker posts exactly the shared message types", async () => {
    const posted: { type?: string }[] = [];
    const { fire } = loadWorker("B" + "A".repeat(86), posted);
    await fire("push", { data: { json: () => ({ id: UUID, title: "Doors open", body: "Now", url: "/schedule" }) } });
    await fire("notificationclick", { notification: { close: () => undefined, data: { id: UUID, title: "Doors open", body: "Now", url: "/schedule" } } });
    await fire("pushsubscriptionchange", {});
    expect(posted.map((m) => m.type)).toEqual([SW_PUSH_RECEIVED, SW_NOTIFICATION_CLICK, SW_PUSH_SUBSCRIPTION_CHANGED]);
    expect(new Set([SW_PUSH_RECEIVED, SW_NOTIFICATION_CLICK, SW_PUSH_SUBSCRIPTION_CHANGED]).size).toBe(3);
  });

  it("the page's hook and popup compare with the shared constants, and the template interpolates them", () => {
    expect(PUSH_SUBSCRIPTION_CHANGED).toBe(SW_PUSH_SUBSCRIPTION_CHANGED);
    const popup = read("src/components/public/notifications/NotificationPopup.tsx");
    expect(popup).toContain("data.type === SW_PUSH_RECEIVED");
    expect(popup).toContain("data.type !== SW_NOTIFICATION_CLICK");
    const template = read("server/worker/services/pwa-assets.ts");
    for (const literal of [SW_PUSH_RECEIVED, SW_NOTIFICATION_CLICK, SW_PUSH_SUBSCRIPTION_CHANGED]) {
      // The literal appears in comments only, never as a posted `type:` value.
      expect(template.includes(`type: "${literal}"`), literal).toBe(false);
    }
  });
});

describe("sw.js keyBytes() <-> applicationServerKey() / isVapidPublicKey()", () => {
  const point = (length: number) => Buffer.from([4, ...Array.from({ length: length - 1 }, (_, i) => (i * 7 + 3) % 256)]).toString("base64url");
  const VALID = point(65);

  async function subscribedKey(publicKey: string): Promise<Uint8Array | null> {
    let key: Uint8Array | null = null;
    const subscribe = vi.fn(async (options: { applicationServerKey: Uint8Array }) => { key = options.applicationServerKey; return {}; });
    const { fire } = loadWorker(publicKey, [], subscribe);
    await fire("pushsubscriptionchange", {});
    return key;
  }

  it("decodes a valid key to the bytes the page subscribes with", async () => {
    expect(isVapidPublicKey(VALID)).toBe(true);
    expect(Array.from((await subscribedKey(VALID)) ?? [])).toEqual(Array.from(applicationServerKey(VALID)));
  });

  it("refuses the keys the validator refuses by length or alphabet (the worker then keeps the old key)", async () => {
    for (const bad of [point(64), point(66), "not base64 !!", "A".repeat(10)]) {
      expect(isVapidPublicKey(bad), bad).toBe(false);
      expect(await subscribedKey(bad), bad).toBeNull();
    }
  });
});
