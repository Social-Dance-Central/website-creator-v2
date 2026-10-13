import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { initWhatsappLinkTracking } from "@/lib/public/whatsapp-link-tracker";
import { track } from "@/lib/public/analytics";

// The listener reports platform events; the vendor mapping is tested in analytics.test.ts.
vi.mock("@/lib/public/analytics", () => ({ track: vi.fn() }));

// The tracker installs a single delegated listener on `document` the first time
// initWhatsappLinkTracking() runs, and is idempotent thereafter. It persists across
// these tests — we clear the mock between each and drive real click events.
describe("initWhatsappLinkTracking", () => {
  // Stop jsdom from attempting real anchor navigation — our tracker doesn't
  // preventDefault (the native link must still open on a real site).
  const swallowNavigation = (e: Event) => {
    e.preventDefault();
  };

  beforeEach(() => {
    initWhatsappLinkTracking();
    document.addEventListener("click", swallowNavigation);
    vi.mocked(track).mockClear();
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

  it("reports a hand-written wa.me link as a whatsapp contact_click", () => {
    clickHtml('<a href="https://wa.me/34123456789">Escríbenos</a>', "a");
    expect(track).toHaveBeenCalledTimes(1);
    expect(track).toHaveBeenCalledWith({ name: "contact_click", channel: "whatsapp" });
  });

  it("reports a hand-written tel: link as a phone contact_click", () => {
    clickHtml('<a href="tel:+34925000000">Llámanos</a>', "a");
    expect(track).toHaveBeenCalledWith({ name: "contact_click", channel: "phone" });
  });

  it("fires when the click lands on a child element inside the wa.me anchor", () => {
    clickHtml('<a href="https://wa.me/34123456789"><strong>WhatsApp</strong></a>', "strong");
    expect(track).toHaveBeenCalledWith({ name: "contact_click", channel: "whatsapp" });
  });

  it("SKIPS platform CTA anchors (data-sdc-cta) to avoid double-counting", () => {
    clickHtml('<a href="https://wa.me/34123456789" data-sdc-cta="">CTA</a>', "a");
    clickHtml('<a href="tel:+34925000000" data-sdc-cta="">Llamar</a>', "a");
    expect(track).not.toHaveBeenCalled();
  });

  it("ignores mailto: and other links", () => {
    clickHtml('<a href="mailto:hola@example.com">Correo</a>', "a");
    clickHtml('<a href="https://example.com">Other</a>', "a");
    expect(track).not.toHaveBeenCalled();
  });
});
