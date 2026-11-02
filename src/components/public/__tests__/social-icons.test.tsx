/**
 * social-icons: accessible names, link attributes (mailto vs https, scheme added only when
 * missing) and the icon set (every known platform has a glyph, unknown ones render nothing).
 */
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { getSocialIcon, socialLinkAnchor, socialPlatformLabel } from "../social-icons";
import type { SocialLink } from "@/types";

const link = (platform: string, url: string) => ({ platform, url }) as unknown as SocialLink;

describe("socialPlatformLabel", () => {
  it.each([
    ["facebook", "Facebook"],
    ["twitter", "X (Twitter)"],
    ["youtube", "YouTube"],
    ["tiktok", "TikTok"],
    ["whatsapp", "WhatsApp"],
  ])("names %s as %s in every language", (platform, label) => {
    expect(socialPlatformLabel(platform, "es")).toBe(label);
    expect(socialPlatformLabel(platform, undefined)).toBe(label);
  });

  it("translates the email label and passes unknown ids through", () => {
    expect(socialPlatformLabel("email", "en")).not.toBe("email");
    expect(socialPlatformLabel("myspace", "en")).toBe("myspace");
  });
});

describe("socialLinkAnchor", () => {
  it("opens email in the mail app, stripping a duplicate mailto: and whitespace", () => {
    expect(socialLinkAnchor(link("email", " hi@x.test "))).toEqual({ href: "mailto:hi@x.test" });
    expect(socialLinkAnchor(link("email", "MAILTO:hi@x.test"))).toEqual({ href: "mailto:hi@x.test" });
  });

  it("opens profiles in a new tab without leaking the opener", () => {
    expect(socialLinkAnchor(link("instagram", "https://instagram.com/x"))).toEqual({
      href: "https://instagram.com/x",
      target: "_blank",
      rel: "noopener noreferrer",
    });
  });

  it("adds https:// only when the URL has no http(s) scheme", () => {
    expect(socialLinkAnchor(link("facebook", "facebook.com/x")).href).toBe("https://facebook.com/x");
    expect(socialLinkAnchor(link("facebook", "http://facebook.com/x")).href).toBe("http://facebook.com/x");
  });
});

describe("getSocialIcon", () => {
  it.each(["facebook", "instagram", "twitter", "youtube", "tiktok", "linkedin", "threads", "pinterest", "whatsapp", "email"])(
    "renders a glyph for %s",
    (platform) => {
      const { container } = render(<>{getSocialIcon(platform)}</>);
      expect(container.querySelector("svg")).not.toBeNull();
    },
  );

  it("renders nothing for an unknown platform", () => {
    const { container } = render(<>{getSocialIcon("myspace")}</>);
    expect(container).toBeEmptyDOMElement();
  });
});
