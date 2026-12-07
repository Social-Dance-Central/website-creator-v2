/**
 * social-platform: which network a button's link points to. The floating button shows that
 * network's logo, so a wrong match puts the wrong logo on a live site and a missed one
 * leaves the label in place.
 */
import { describe, expect, it } from "vitest";
import { SOCIAL_PLATFORM_NAMES, socialPlatformName, socialPlatformOfLink } from "../social-platform";

describe("socialPlatformOfLink", () => {
  it.each([
    ["https://wa.me/34600000000", "whatsapp"],
    ["https://api.whatsapp.com/send?phone=34600000000", "whatsapp"],
    ["https://chat.whatsapp.com/AbCdEf123", "whatsapp"],
    ["https://t.me/aurorafest", "telegram"],
    ["https://telegram.me/aurorafest", "telegram"],
    ["https://www.instagram.com/aurorafest", "instagram"],
    ["https://ig.me/m/aurorafest", "instagram"],
    ["https://m.facebook.com/aurorafest", "facebook"],
    ["https://fb.me/aurorafest", "facebook"],
    ["https://x.com/aurorafest", "twitter"],
    ["https://twitter.com/aurorafest", "twitter"],
    ["https://www.youtube.com/@aurorafest", "youtube"],
    ["https://youtu.be/dQw4w9WgXcQ", "youtube"],
    ["https://vm.tiktok.com/ZM123/", "tiktok"],
    ["https://www.linkedin.com/company/aurorafest", "linkedin"],
    ["https://www.threads.net/@aurorafest", "threads"],
    ["https://www.threads.com/@aurorafest", "threads"],
    ["https://www.pinterest.com/aurorafest", "pinterest"],
    ["https://www.pinterest.es/aurorafest", "pinterest"],
    ["https://www.pinterest.co.uk/aurorafest", "pinterest"],
    ["https://www.pinterest.com.mx/aurorafest", "pinterest"],
    ["https://pin.it/abc123", "pinterest"],
    ["mailto:hola@example.com", "email"],
  ])("recognises %s as %s", (target, platform) => {
    expect(socialPlatformOfLink("url", target)).toBe(platform);
    // An action with no stored type is a URL too.
    expect(socialPlatformOfLink(undefined, target)).toBe(platform);
  });

  it("recognises a link typed without https://, as the button's own link does", () => {
    expect(socialPlatformOfLink("url", "wa.me/34600000000")).toBe("whatsapp");
    expect(socialPlatformOfLink("url", "instagram.com/aurorafest")).toBe("instagram");
  });

  it("ignores the host's letter case", () => {
    expect(socialPlatformOfLink("url", "https://WWW.Instagram.COM/aurorafest")).toBe("instagram");
  });

  it("treats a WhatsApp action (a phone number) as WhatsApp, unless it holds no digit", () => {
    expect(socialPlatformOfLink("whatsapp", "+34 600 000 000")).toBe("whatsapp");
    expect(socialPlatformOfLink("whatsapp", "call us")).toBeNull();
  });

  it.each([
    // Hosts that only END in a network's letters.
    "https://netflix.com/title/1",
    "https://sowa.me/x",
    "https://at.me/x",
    "https://notinstagram.com/x",
    // The network's name somewhere other than the host.
    "https://example.com/?ref=instagram.com",
    "https://instagram.com.example.org/x",
    // Not a network at all.
    "https://example.com/tickets",
    "tel:+34600000000",
    "/programme",
    "programme",
    "#section-abc",
    "javascript:alert(1)",
  ])("does not take %s for a network", (target) => {
    expect(socialPlatformOfLink("url", target)).toBeNull();
  });

  it("returns null for a scroll action, whatever its target looks like", () => {
    expect(socialPlatformOfLink("scroll-to-section", "instagram.com")).toBeNull();
  });

  it("returns null when there is no target", () => {
    expect(socialPlatformOfLink("url", "")).toBeNull();
    expect(socialPlatformOfLink("url", null)).toBeNull();
    expect(socialPlatformOfLink("whatsapp", undefined)).toBeNull();
  });
});

describe("socialPlatformName", () => {
  it("names every known network", () => {
    for (const [platform, name] of Object.entries(SOCIAL_PLATFORM_NAMES)) {
      expect(socialPlatformName(platform)).toBe(name);
    }
  });

  it("returns undefined for an unknown id, including an Object.prototype key", () => {
    expect(socialPlatformName("myspace")).toBeUndefined();
    expect(socialPlatformName("constructor")).toBeUndefined();
  });
});
