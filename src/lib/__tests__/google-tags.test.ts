/**
 * google-tags.ts tests — consent-gated Google tags (GA4 + Google Ads) runtime.
 * Verifies gtag.js never loads or sends without a configured id + the matching consent (GA4 ←
 * analytics, Ads ← marketing), that every dataLayer entry is a real `arguments` object (gtag.js
 * ignores arrays), that Consent Mode v2 default/update signals are queued before any `config`,
 * that loading is idempotent, and that the single Ads conversion only fires when Ads is configured
 * (marketing consent) with both an Ads id and a conversion label.
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  getGa4Id,
  getGoogleAdsId,
  getGoogleAdsConversionLabel,
  getGa4LeadEventName,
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
  __googleAdsPhoneConversionLabel?: string;
  __ga4LeadEvents?: Record<string, string>;
  __googleTagsLoaded?: boolean;
  __ga4Configured?: boolean;
  __googleAdsConfigured?: boolean;
};

function w(): TagsWindow {
  return window as unknown as TagsWindow;
}

function setConsent(marketing: boolean, analytics = marketing) {
  localStorage.setItem(
    "cookie_preferences",
    JSON.stringify({ essential: true, analytics, marketing, savedAt: "x" }),
  );
}

/** The `arguments` objects queued through the gtag stub (each dataLayer entry is a call's args). */
function calls(): unknown[][] {
  return ((w().dataLayer ?? []) as ArrayLike<unknown>[]).map((args) => Array.from(args));
}

function configTargets(): unknown[] {
  return calls().filter((args) => args[0] === "config").map((args) => args[1]);
}

function consentCalls(): unknown[][] {
  return calls().filter((args) => args[0] === "consent");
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
  delete win.__googleAdsPhoneConversionLabel;
  delete win.__ga4LeadEvents;
  delete win.__googleTagsLoaded;
  delete win.__ga4Configured;
  delete win.__googleAdsConfigured;
  document.head.querySelectorAll("script[src*='googletagmanager.com/gtag/js']").forEach((el) => {
    el.remove();
  });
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

  it("reads the WhatsApp (default) and phone conversion labels separately", () => {
    w().__googleAdsConversionLabel = "waLABEL";
    w().__googleAdsPhoneConversionLabel = "telLABEL";
    expect(getGoogleAdsConversionLabel()).toBe("waLABEL");
    expect(getGoogleAdsConversionLabel("whatsapp")).toBe("waLABEL");
    expect(getGoogleAdsConversionLabel("phone")).toBe("telLABEL");
  });

  it("GA4 lead event names default when the site sets none", () => {
    expect(getGa4LeadEventName("lead")).toBe("generate_lead");
    expect(getGa4LeadEventName("lead_whatsapp")).toBe("generate_lead_whatsapp");
    expect(getGa4LeadEventName("lead_phone")).toBe("generate_lead_phone");
  });

  it("GA4 lead event names use the site's valid overrides only", () => {
    w().__ga4LeadEvents = { lead: "generar_lead", lead_phone: "1-bad name" };
    expect(getGa4LeadEventName("lead")).toBe("generar_lead");
    expect(getGa4LeadEventName("lead_whatsapp")).toBe("generate_lead_whatsapp");
    expect(getGa4LeadEventName("lead_phone")).toBe("generate_lead_phone");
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

  it("does not load without consent", () => {
    w().__ga4Id = "G-ABC123";
    applyGoogleTagsConsent(); // no prefs saved yet
    expect(w().__googleTagsLoaded).toBeUndefined();

    setConsent(false);
    applyGoogleTagsConsent();
    expect(w().__googleTagsLoaded).toBeUndefined();
    expect(w().gtag).toBeUndefined();
  });

  it("does not load GA4-only tags with marketing consent alone", () => {
    w().__ga4Id = "G-ABC123";
    setConsent(true, false);
    applyGoogleTagsConsent();
    expect(w().__googleTagsLoaded).toBeUndefined();
  });

  it("does not load Ads-only tags with analytics consent alone", () => {
    w().__googleAdsId = "AW-987";
    setConsent(false, true);
    applyGoogleTagsConsent();
    expect(w().__googleTagsLoaded).toBeUndefined();
  });

  it("loads and configs GA4 + Ads once both consents are granted", () => {
    w().__ga4Id = "G-ABC123";
    w().__googleAdsId = "AW-987";
    setConsent(true, true);
    applyGoogleTagsConsent();

    expect(w().__googleTagsLoaded).toBe(true);
    expect(typeof w().gtag).toBe("function");
    // js + config(GA4) + config(Ads) were queued through the stub.
    const commands = calls().map((args) => args[0]);
    expect(commands).toContain("js");
    expect(configTargets()).toEqual(["G-ABC123", "AW-987"]);
    const script = document.head.querySelector<HTMLScriptElement>("script[src*='gtag/js']");
    expect(script?.src).toContain("id=G-ABC123");
  });

  it("queues real `arguments` objects, not arrays (gtag.js ignores arrays)", () => {
    w().__ga4Id = "G-ABC123";
    setConsent(false, true);
    applyGoogleTagsConsent();

    const entries = w().dataLayer ?? [];
    expect(entries.length).toBeGreaterThan(0);
    for (const entry of entries) {
      expect(Array.isArray(entry)).toBe(false);
      expect(Object.prototype.toString.call(entry)).toBe("[object Arguments]");
    }
  });

  it("queues Consent Mode v2 default (all denied) then the visitor's update before any config", () => {
    w().__ga4Id = "G-ABC123";
    w().__googleAdsId = "AW-987";
    setConsent(false, true);
    applyGoogleTagsConsent();

    const all = calls();
    expect(all[0]).toEqual([
      "consent",
      "default",
      {
        analytics_storage: "denied",
        ad_storage: "denied",
        ad_user_data: "denied",
        ad_personalization: "denied",
      },
    ]);
    expect(all[1]).toEqual([
      "consent",
      "update",
      {
        analytics_storage: "granted",
        ad_storage: "denied",
        ad_user_data: "denied",
        ad_personalization: "denied",
      },
    ]);
    const firstConfig = all.findIndex((args) => args[0] === "config");
    expect(firstConfig).toBeGreaterThan(1);
  });

  it("analytics-only consent configs GA4 but not Ads", () => {
    w().__ga4Id = "G-ABC123";
    w().__googleAdsId = "AW-987";
    setConsent(false, true);
    applyGoogleTagsConsent();
    expect(configTargets()).toEqual(["G-ABC123"]);
  });

  it("marketing-only consent configs Ads but not GA4, loading gtag.js for the Ads id", () => {
    w().__ga4Id = "G-ABC123";
    w().__googleAdsId = "AW-987";
    setConsent(true, false);
    applyGoogleTagsConsent();
    expect(configTargets()).toEqual(["AW-987"]);
    const script = document.head.querySelector<HTMLScriptElement>("script[src*='gtag/js']");
    expect(script?.src).toContain("id=AW-987");
  });

  it("a later grant sends a consent update and configs the newly allowed tag once", () => {
    w().__ga4Id = "G-ABC123";
    w().__googleAdsId = "AW-987";
    setConsent(false, true);
    applyGoogleTagsConsent();

    setConsent(true, true);
    applyGoogleTagsConsent();
    applyGoogleTagsConsent();

    expect(configTargets()).toEqual(["G-ABC123", "AW-987"]);
    const lastUpdate = consentCalls().at(-1);
    expect(lastUpdate?.[2]).toEqual({
      analytics_storage: "granted",
      ad_storage: "granted",
      ad_user_data: "granted",
      ad_personalization: "granted",
    });
    expect(document.head.querySelectorAll("script[src*='gtag/js']")).toHaveLength(1);
  });

  it("a revocation after load sends a denied consent update", () => {
    w().__ga4Id = "G-ABC123";
    setConsent(true, true);
    applyGoogleTagsConsent();

    setConsent(false, false);
    applyGoogleTagsConsent();
    const lastUpdate = consentCalls().at(-1);
    expect(lastUpdate?.[1]).toBe("update");
    expect(lastUpdate?.[2]).toEqual({
      analytics_storage: "denied",
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied",
    });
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
      trackGoogleAdsConversion("whatsapp");
    }).not.toThrow();
  });

  it("no-ops when GA4-only (no Ads id or label)", () => {
    w().__ga4Id = "G-ABC123";
    setConsent(true);
    applyGoogleTagsConsent();

    trackGoogleAdsConversion("whatsapp");
    const conv = calls().find((args) => args[0] === "event" && args[1] === "conversion");
    expect(conv).toBeUndefined();
  });

  it("no-ops without marketing consent even when Ads id + label are configured", () => {
    w().__ga4Id = "G-ABC123";
    w().__googleAdsId = "AW-987";
    w().__googleAdsConversionLabel = "abcDEF";
    setConsent(false, true);
    applyGoogleTagsConsent();

    trackGoogleAdsConversion("whatsapp");
    const conv = calls().find((args) => args[0] === "event" && args[1] === "conversion");
    expect(conv).toBeUndefined();
  });

  it("fires the conversion with send_to when Ads id + label are configured", () => {
    w().__googleAdsId = "AW-987";
    w().__googleAdsConversionLabel = "abcDEF";
    setConsent(true);
    applyGoogleTagsConsent();

    trackGoogleAdsConversion("whatsapp");
    const conv = calls().find((args) => args[0] === "event" && args[1] === "conversion");
    expect(conv).toBeDefined();
    expect((conv![2] as { send_to?: string }).send_to).toBe("AW-987/abcDEF");
  });

  it("sends each channel's own label (WhatsApp vs phone)", () => {
    w().__googleAdsId = "AW-987";
    w().__googleAdsConversionLabel = "waLABEL";
    w().__googleAdsPhoneConversionLabel = "telLABEL";
    setConsent(true);
    applyGoogleTagsConsent();

    trackGoogleAdsConversion("whatsapp");
    trackGoogleAdsConversion("phone");
    const sendTo = calls()
      .filter((args) => args[0] === "event" && args[1] === "conversion")
      .map((args) => (args[2] as { send_to?: string }).send_to);
    expect(sendTo).toEqual(["AW-987/waLABEL", "AW-987/telLABEL"]);
  });

  it("a phone click never borrows the WhatsApp label when no phone label is set", () => {
    w().__googleAdsId = "AW-987";
    w().__googleAdsConversionLabel = "waLABEL";
    setConsent(true);
    applyGoogleTagsConsent();

    trackGoogleAdsConversion("phone");
    const conv = calls().find((args) => args[0] === "event" && args[1] === "conversion");
    expect(conv).toBeUndefined();
  });
});
