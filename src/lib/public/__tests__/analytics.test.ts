import { describe, it, expect, vi, beforeEach } from "vitest";
import { track } from "@/lib/public/analytics";
import { trackGoogleEvent, trackGoogleAdsConversion, getGa4LeadEventName } from "@/lib/google-tags";
import { trackMetaPixelEvent } from "@/lib/meta-pixel";

vi.mock("@/lib/google-tags", () => ({
  trackGoogleEvent: vi.fn(),
  trackGoogleAdsConversion: vi.fn(),
  getGa4LeadEventName: vi.fn(),
}));
vi.mock("@/lib/meta-pixel", () => ({ trackMetaPixelEvent: vi.fn() }));

const DEFAULTS = { lead: "generate_lead", lead_whatsapp: "generate_lead_whatsapp", lead_phone: "generate_lead_phone" };

describe("analytics.track — destination mapping", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getGa4LeadEventName).mockImplementation((key) => DEFAULTS[key]);
  });

  it("contact_click whatsapp → GA4 channel + general lead, WhatsApp Ads label, Meta Lead", () => {
    track({ name: "contact_click", channel: "whatsapp" });
    expect(vi.mocked(trackGoogleEvent).mock.calls).toEqual([["generate_lead_whatsapp"], ["generate_lead"]]);
    expect(trackGoogleAdsConversion).toHaveBeenCalledWith("whatsapp");
    expect(trackMetaPixelEvent).toHaveBeenCalledWith("Lead");
  });

  it("contact_click phone → GA4 channel + general lead, phone Ads label, Meta Contact", () => {
    track({ name: "contact_click", channel: "phone" });
    expect(vi.mocked(trackGoogleEvent).mock.calls).toEqual([["generate_lead_phone"], ["generate_lead"]]);
    expect(trackGoogleAdsConversion).toHaveBeenCalledWith("phone");
    expect(trackMetaPixelEvent).toHaveBeenCalledWith("Contact");
  });

  it("uses the site's GA4 lead event names (e.g. a Spanish general lead event)", () => {
    vi.mocked(getGa4LeadEventName).mockImplementation((key) => (key === "lead" ? "generar_lead" : DEFAULTS[key]));
    track({ name: "contact_click", channel: "whatsapp" });
    expect(vi.mocked(trackGoogleEvent).mock.calls).toEqual([["generate_lead_whatsapp"], ["generar_lead"]]);
    track({ name: "form_submit" });
    expect(trackGoogleEvent).toHaveBeenLastCalledWith("generar_lead");
  });

  it("outbound_click → GA4 cta_click (external) + Meta Contact, never an Ads conversion", () => {
    track({ name: "outbound_click" });
    expect(trackGoogleEvent).toHaveBeenCalledWith("cta_click", { link_type: "external" });
    expect(trackMetaPixelEvent).toHaveBeenCalledWith("Contact");
    expect(trackGoogleAdsConversion).not.toHaveBeenCalled();
  });

  it("form_submit → GA4 general lead + Meta Lead, no Ads conversion", () => {
    track({ name: "form_submit" });
    expect(trackGoogleEvent).toHaveBeenCalledWith("generate_lead");
    expect(trackMetaPixelEvent).toHaveBeenCalledWith("Lead");
    expect(trackGoogleAdsConversion).not.toHaveBeenCalled();
  });

  it("cta_click (blog post) → GA4 cta_click with source + slug only", () => {
    track({ name: "cta_click", source: "blog_post", postSlug: "mi-entrada" });
    expect(trackGoogleEvent).toHaveBeenCalledWith("cta_click", { link_type: "blog_post", post_slug: "mi-entrada" });
    expect(trackMetaPixelEvent).not.toHaveBeenCalled();
    expect(trackGoogleAdsConversion).not.toHaveBeenCalled();
  });
});
