/**
 * google-tags.ts tests — consent-gated Google tags (GA4 + Google Ads) runtime.
 * Verifies gtag.js never loads or sends without a configured id + marketing consent, that loading
 * is idempotent, that GA4 + Ads are configured, and that the single Ads conversion only fires when
 * both an Ads id and a conversion label are present.
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  getGa4Id,
  getGoogleAdsId,
  isGoogleTagsConfigured,
  getGtag,
  applyGoogleTagsConsent,
  trackGoogleEvent,
  trackGoogleAdsConversion,
} from "@/lib/google-tags";

type TagsWindow = {
  gtag?: (...a: unknown[]) => void;
  dataLayer?: unknown[];
  __ga4Id?: string;
  __googleAdsId?: string;
  __googleAdsConversionLabel?: string;
  __googleTagsLoaded?: boolean;
};

function w(): TagsWindow {
  return window as unknown as TagsWindow;
}

function setConsent(marketing: boolean, analytics = false) {
  localStorage.setItem(
    "cookie_preferences",
    JSON.stringify({ essential: true, analytics, marketing, savedAt: "x" }),
  );
}

/** The args arrays queued through the gtag stub (each dataLayer entry is a call's args). */
function calls(): unknown[][] {
  return (w().dataLayer ?? []) as unknown[][];
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  const win = w();
  delete win.gtag;
  delete win.dataLayer;
  delete win.__ga4Id;
  delete win.__googleAdsId;
  delete win.__googleAdsConversionLabel;
  delete win.__googleTagsLoaded;
});

describe("google-tags — configuration", () => {
  it("reports not configured with no injected ids", () => {
    expect(getGa4Id()).toBeUndefined();
    expect(getGoogleAdsId()).toBeUndefined();
    expect(isGoogleTagsConfigured()).toBe(false);
  });

  it("reports configured once a GA4 id is injected", () => {
    w().__ga4Id = "G-ABC123";
    expect(getGa4Id()).toBe("G-ABC123");
    expect(isGoogleTagsConfigured()).toBe(true);
  });

  it("reports configured with only an Ads id", () => {
    w().__googleAdsId = "AW-987";
    expect(getGoogleAdsId()).toBe("AW-987");
    expect(isGoogleTagsConfigured()).toBe(true);
  });
});

describe("google-tags — applyGoogleTagsConsent", () => {
  it("no-ops when no id is configured (editor preview / disabled)", () => {
    setConsent(true);
    applyGoogleTagsConsent();
    expect(w().gtag).toBeUndefined();
    expect(w().__googleTagsLoaded).toBeUndefined();
  });

  it("does not load without marketing consent", () => {
    w().__ga4Id = "G-ABC123";
    applyGoogleTagsConsent(); // no prefs saved yet
    expect(w().__googleTagsLoaded).toBeUndefined();

    setConsent(false);
    applyGoogleTagsConsent();
    expect(w().__googleTagsLoaded).toBeUndefined();
    expect(w().gtag).toBeUndefined();
  });

  it("loads and configs GA4 + Ads once marketing consent is granted", () => {
    w().__ga4Id = "G-ABC123";
    w().__googleAdsId = "AW-987";
    setConsent(true);
    applyGoogleTagsConsent();

    expect(w().__googleTagsLoaded).toBe(true);
    expect(typeof w().gtag).toBe("function");
    // js + config(GA4) + config(Ads) were queued through the stub.
    const commands = calls().map((args) => args[0]);
    expect(commands).toContain("js");
    const configTargets = calls().filter((args) => args[0] === "config").map((args) => args[1]);
    expect(configTargets).toContain("G-ABC123");
    expect(configTargets).toContain("AW-987");
  });

  it("is idempotent — a second apply does not re-load", () => {
    w().__ga4Id = "G-ABC123";
    setConsent(true);
    applyGoogleTagsConsent();
    const firstGtag = w().gtag;
    applyGoogleTagsConsent();
    expect(w().gtag).toBe(firstGtag);
  });
});

describe("google-tags — trackGoogleEvent", () => {
  it("no-ops when gtag has not loaded", () => {
    expect(() => {
      trackGoogleEvent("generate_lead");
    }).not.toThrow();
    expect(w().gtag).toBeUndefined();
  });

  it("sends the event after gtag has loaded", () => {
    w().__ga4Id = "G-ABC123";
    setConsent(true);
    applyGoogleTagsConsent();
    expect(getGtag()).toBeDefined();

    trackGoogleEvent("generate_lead");
    const leadCall = calls().find((args) => args[0] === "event" && args[1] === "generate_lead");
    expect(leadCall).toBeDefined();
  });
});

describe("google-tags — trackGoogleAdsConversion", () => {
  it("no-ops when gtag has not loaded", () => {
    expect(() => {
      trackGoogleAdsConversion();
    }).not.toThrow();
  });

  it("no-ops when GA4-only (no Ads id or label)", () => {
    w().__ga4Id = "G-ABC123";
    setConsent(true);
    applyGoogleTagsConsent();

    trackGoogleAdsConversion();
    const conv = calls().find((args) => args[0] === "event" && args[1] === "conversion");
    expect(conv).toBeUndefined();
  });

  it("fires the conversion with send_to when Ads id + label are configured", () => {
    w().__googleAdsId = "AW-987";
    w().__googleAdsConversionLabel = "abcDEF";
    setConsent(true);
    applyGoogleTagsConsent();

    trackGoogleAdsConversion();
    const conv = calls().find((args) => args[0] === "event" && args[1] === "conversion");
    expect(conv).toBeDefined();
    expect((conv![2] as { send_to?: string }).send_to).toBe("AW-987/abcDEF");
  });
});
