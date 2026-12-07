/**
 * social-icons: accessible names, link attributes (mailto vs https, scheme added only when
 * missing), the icon set (every known platform has a glyph, unknown ones render nothing) and
 * the logo set the floating button uses (a network's own logo where the icon set has a
 * generic stand-in).
 */
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { getSocialIcon, getSocialLogo, socialLinkAnchor, socialPlatformLabel } from "../social-icons";
import { SOCIAL_PLATFORM_NAMES } from "@/lib/public/social-platform";
import type { SocialLink } from "@/types";

const link = (platform: string, url: string) => ({ platform, url }) as unknown as SocialLink;

describe("socialPlatformLabel", () => {
  it.each([
    ["facebook", "Facebook"],
    ["twitter", "X (Twitter)"],
    ["youtube", "YouTube"],
    ["tiktok", "TikTok"],
    ["whatsapp", "WhatsApp"],
    ["telegram", "Telegram"],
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

  it("is 20px unless a size class is passed", () => {
    for (const platform of ["facebook", "whatsapp"]) {
      const standard = render(<>{getSocialIcon(platform)}</>).container.querySelector("svg");
      expect(standard).toHaveClass("h-5", "w-5");
      const sized = render(<>{getSocialIcon(platform, "size-7")}</>).container.querySelector("svg");
      expect(sized).toHaveClass("size-7");
      expect(sized).not.toHaveClass("h-5");
    }
  });
});

describe("getSocialLogo", () => {
  // Every network a link can resolve to: an id with no logo would silently leave the
  // floating button with its label.
  const LOGO_PLATFORMS = Object.keys(SOCIAL_PLATFORM_NAMES);

  it.each(LOGO_PLATFORMS)("renders one decorative svg for %s, in the given size", (platform) => {
    const { container } = render(<>{getSocialLogo(platform, "size-7")}</>);
    const svgs = container.querySelectorAll("svg");
    expect(svgs).toHaveLength(1);
    expect(svgs[0]).toHaveClass("size-7");
    expect(svgs[0]).toHaveAttribute("aria-hidden", "true");
  });

  // The footers' generic lucide stand-ins would not be recognised alone on a button.
  it.each([
    ["whatsapp", "lucide-message-circle"],
    ["tiktok", "lucide-music"],
    ["threads", "lucide-at-sign"],
    ["pinterest", "lucide-pin"],
  ])("draws %s's own logo, not the footer's generic icon", (platform, standIn) => {
    expect(render(<>{getSocialIcon(platform)}</>).container.querySelector("svg")).toHaveClass(standIn);
    const logo = render(<>{getSocialLogo(platform)}</>).container.querySelector("svg");
    expect(logo).not.toHaveClass(standIn);
    expect(logo?.querySelectorAll("path")).toHaveLength(1);
  });

  it("gives Telegram a logo although the footer icon set has none", () => {
    expect(render(<>{getSocialIcon("telegram")}</>).container).toBeEmptyDOMElement();
    expect(render(<>{getSocialLogo("telegram")}</>).container.querySelector("svg")).not.toBeNull();
  });

  it("draws every logo in the button's own colour only", () => {
    // A hard-coded fill (the footer YouTube icon's white play triangle) vanishes on a
    // white-on-colour button.
    for (const platform of LOGO_PLATFORMS) {
      const { container } = render(<>{getSocialLogo(platform)}</>);
      const painted = [...container.querySelectorAll("[fill], [stroke]")].flatMap((el) => [
        el.getAttribute("fill"),
        el.getAttribute("stroke"),
      ]);
      expect(painted.filter((value) => value !== null && value !== "none" && value !== "currentColor")).toEqual([]);
    }
  });

  it("renders nothing for an unknown platform, including an Object.prototype key", () => {
    expect(render(<>{getSocialLogo("myspace")}</>).container).toBeEmptyDOMElement();
    expect(render(<>{getSocialLogo("constructor")}</>).container).toBeEmptyDOMElement();
  });
});
