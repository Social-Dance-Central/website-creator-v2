import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { initWhatsappLinkTracking } from "@/lib/public/whatsapp-link-tracker";
import { trackGoogleEvent, trackGoogleAdsConversion } from "@/lib/google-tags";
import { trackMetaPixelEvent } from "@/lib/meta-pixel";

vi.mock("@/lib/google-tags", () => ({
  trackGoogleEvent: vi.fn(),
  trackGoogleAdsConversion: vi.fn(),
}));
vi.mock("@/lib/meta-pixel", () => ({
  trackMetaPixelEvent: vi.fn(),
}));

// The tracker installs a single delegated listener on `document` the first time
// initWhatsappLinkTracking() runs, and is idempotent thereafter. It persists across
// these tests — we clear the mocked trackers between each and drive real click events.
describe("initWhatsappLinkTracking", () => {
  // Stop jsdom from attempting real anchor navigation (a "Not implemented: navigation"
  // warning) — our tracker doesn't preventDefault (the native link must still open on a
  // real site), so we suppress navigation only in the test harness. defaultPrevented does
  // not affect the tracker, which acts on any click over a wa.me anchor.
  const swallowNavigation = (e: Event) => {
    e.preventDefault();
  };

  beforeEach(() => {
    initWhatsappLinkTracking();
    document.addEventListener("click", swallowNavigation);
    vi.mocked(trackGoogleEvent).mockClear();
    vi.mocked(trackGoogleAdsConversion).mockClear();
    vi.mocked(trackMetaPixelEvent).mockClear();
    document.body.innerHTML = "";
  });

  afterEach(() => {
    document.removeEventListener("click", swallowNavigation);
    document.body.innerHTML = "";
  });

  const clickHtml = (html: string, selector: string) => {
    document.body.innerHTML = html;
    document.querySelector<HTMLElement>(selector)!.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true }),
    );
  };

  it("fires Lead + generate_lead_whatsapp + generar_lead + WhatsApp Ads conversion for a hand-written wa.me link", () => {
    clickHtml('<a href="https://wa.me/34123456789">Escríbenos</a>', "a");
    expect(trackMetaPixelEvent).toHaveBeenCalledWith("Lead");
    expect(trackGoogleEvent).toHaveBeenCalledWith("generate_lead_whatsapp");
    expect(trackGoogleEvent).toHaveBeenCalledWith("generar_lead");
    expect(trackGoogleAdsConversion).toHaveBeenCalledTimes(1);
    expect(trackGoogleAdsConversion).toHaveBeenCalledWith("whatsapp");
  });

  it("fires Contact + generate_lead_phone + generar_lead + phone Ads conversion for a hand-written tel: link", () => {
    clickHtml('<a href="tel:+34925000000">Llámanos</a>', "a");
    expect(trackMetaPixelEvent).toHaveBeenCalledWith("Contact");
    expect(trackGoogleEvent).toHaveBeenCalledWith("generate_lead_phone");
    expect(trackGoogleEvent).toHaveBeenCalledWith("generar_lead");
    expect(trackGoogleAdsConversion).toHaveBeenCalledTimes(1);
    expect(trackGoogleAdsConversion).toHaveBeenCalledWith("phone");
  });

  it("ignores a hand-written mailto: link (email is not measured)", () => {
    clickHtml('<a href="mailto:hola@example.com">Correo</a>', "a");
    expect(trackGoogleEvent).not.toHaveBeenCalled();
    expect(trackGoogleAdsConversion).not.toHaveBeenCalled();
    expect(trackMetaPixelEvent).not.toHaveBeenCalled();
  });

  it("fires when the click lands on a child element inside the wa.me anchor", () => {
    clickHtml('<a href="https://wa.me/34123456789"><strong>WhatsApp</strong></a>', "strong");
    expect(trackMetaPixelEvent).toHaveBeenCalledWith("Lead");
    expect(trackGoogleAdsConversion).toHaveBeenCalledTimes(1);
  });

  it("SKIPS platform CTA anchors (data-sdc-cta) to avoid double-counting", () => {
    clickHtml('<a href="https://wa.me/34123456789" data-sdc-cta="">CTA</a>', "a");
    expect(trackMetaPixelEvent).not.toHaveBeenCalled();
    expect(trackGoogleEvent).not.toHaveBeenCalled();
    expect(trackGoogleAdsConversion).not.toHaveBeenCalled();
  });

  it("SKIPS platform tel: CTA anchors (data-sdc-cta) too", () => {
    clickHtml('<a href="tel:+34925000000" data-sdc-cta="">Llamar</a>', "a");
    expect(trackGoogleEvent).not.toHaveBeenCalled();
    expect(trackGoogleAdsConversion).not.toHaveBeenCalled();
  });

  it("ignores non-contact links", () => {
    clickHtml('<a href="https://example.com">Other</a>', "a");
    expect(trackMetaPixelEvent).not.toHaveBeenCalled();
    expect(trackGoogleEvent).not.toHaveBeenCalled();
    expect(trackGoogleAdsConversion).not.toHaveBeenCalled();
  });
});
