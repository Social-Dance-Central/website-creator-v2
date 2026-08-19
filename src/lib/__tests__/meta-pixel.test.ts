/**
 * meta-pixel.ts tests — consent-gated Meta Pixel runtime.
 * Verifies the pixel never loads or sends without a configured id + marketing consent, that
 * loading is idempotent, and that event tracking is a no-op until the pixel has loaded.
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  getMetaPixelId,
  isMetaPixelConfigured,
  getMetaPixel,
  applyMetaPixelConsent,
  trackMetaPixelEvent,
} from "@/lib/meta-pixel";

type PixelWindow = {
  fbq?: ((...a: unknown[]) => void) & { queue?: unknown[] };
  _fbq?: unknown;
  __metaPixelId?: string;
  __metaPixelLoaded?: boolean;
};

function w(): PixelWindow {
  return window as unknown as PixelWindow;
}

function setConsent(marketing: boolean, analytics = false) {
  localStorage.setItem(
    "cookie_preferences",
    JSON.stringify({ essential: true, analytics, marketing, savedAt: "x" }),
  );
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  const win = w();
  delete win.fbq;
  delete win._fbq;
  delete win.__metaPixelId;
  delete win.__metaPixelLoaded;
});

describe("meta-pixel — configuration", () => {
  it("reports not configured with no injected id", () => {
    expect(getMetaPixelId()).toBeUndefined();
    expect(isMetaPixelConfigured()).toBe(false);
  });

  it("reports configured once an id is injected", () => {
    w().__metaPixelId = "123";
    expect(getMetaPixelId()).toBe("123");
    expect(isMetaPixelConfigured()).toBe(true);
  });
});

describe("meta-pixel — applyMetaPixelConsent", () => {
  it("no-ops when no id is configured (editor preview / disabled)", () => {
    setConsent(true);
    applyMetaPixelConsent();
    expect(w().fbq).toBeUndefined();
    expect(w().__metaPixelLoaded).toBeUndefined();
  });

  it("does not load without marketing consent", () => {
    w().__metaPixelId = "123";
    applyMetaPixelConsent(); // no prefs saved yet
    expect(w().__metaPixelLoaded).toBeUndefined();

    setConsent(false);
    applyMetaPixelConsent();
    expect(w().__metaPixelLoaded).toBeUndefined();
    expect(w().fbq).toBeUndefined();
  });

  it("loads, inits, and tracks PageView once marketing consent is granted", () => {
    w().__metaPixelId = "555";
    setConsent(true);
    applyMetaPixelConsent();

    expect(w().__metaPixelLoaded).toBe(true);
    expect(typeof w().fbq).toBe("function");
    // init + PageView were queued through the stub.
    const queue = w().fbq!.queue ?? [];
    const events = queue.map((args) => (args as unknown[])[0]);
    expect(events).toContain("init");
    expect(events).toContain("track");
  });

  it("is idempotent — a second apply does not re-load", () => {
    w().__metaPixelId = "555";
    setConsent(true);
    applyMetaPixelConsent();
    const firstFbq = w().fbq;
    applyMetaPixelConsent();
    expect(w().fbq).toBe(firstFbq);
  });
});

describe("meta-pixel — trackMetaPixelEvent", () => {
  it("no-ops when the pixel has not loaded", () => {
    // Nothing configured / no consent → getMetaPixel() is undefined.
    expect(() => {
      trackMetaPixelEvent("Lead");
    }).not.toThrow();
    expect(w().fbq).toBeUndefined();
  });

  it("sends the event after the pixel has loaded", () => {
    w().__metaPixelId = "555";
    setConsent(true);
    applyMetaPixelConsent();
    expect(getMetaPixel()).toBeDefined();

    trackMetaPixelEvent("Lead");
    const queue = w().fbq!.queue ?? [];
    const leadCall = queue.find((args) => (args as unknown[])[1] === "Lead");
    expect(leadCall).toBeDefined();
  });
});
