import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { BottomCTA } from "@/components/public/BottomCTA";
import type { Section } from "@/types";

const inlineSection = { id: "abc", navigation_mode: "menu" } as unknown as Section;

/**
 * On the published site (no PreviewNav provider) the CTA must be a REAL anchor so
 * the browser performs the navigation/scroll — this is the bug the change fixes.
 */
describe("BottomCTA (published render)", () => {
  it("renders a scroll-to-section CTA as a root-anchored hash link", () => {
    const { container } = render(
      <BottomCTA
        label="Get Tickets"
        ctaType="scroll-to-section"
        ctaTarget="abc"
        sections={[inlineSection]}
        primaryColor="#3b82f6"
      />,
    );
    const a = container.querySelector("a");
    expect(a).not.toBeNull();
    expect(a?.getAttribute("href")).toBe("/#section-abc");
    // Native link → no JS interception on the published site.
    expect(a?.textContent).toContain("Get Tickets");
  });

  it("renders an external-URL CTA as an anchor that opens in a new tab", () => {
    const { container } = render(
      <BottomCTA label="Visit" ctaType="url" ctaTarget="example.com" primaryColor="#3b82f6" />,
    );
    const a = container.querySelector("a");
    expect(a?.getAttribute("href")).toBe("https://example.com");
    expect(a?.getAttribute("target")).toBe("_blank");
    expect(a?.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("respects the page gradient_direction for buttonStyle=gradient", () => {
    const { container } = render(
      <BottomCTA
        label="Join"
        ctaType="url"
        ctaTarget="example.com"
        primaryColor="#3b82f6"
        buttonStyle="gradient"
        gradientStart="#111111"
        gradientEnd="#222222"
        gradientDirection="horizontal"
      />,
    );
    const a = container.querySelector("a");
    expect(a?.style.background).toContain("90deg");
  });

  it("uses the base Button secondary variant (no inline colors) for buttonStyle=secondary", () => {
    const { container } = render(
      <BottomCTA
        label="Join"
        ctaType="url"
        ctaTarget="example.com"
        primaryColor="#3b82f6"
        buttonStyle="secondary"
      />,
    );
    const a = container.querySelector("a");
    // secondary variant → chrome token, which falls back to the site --secondary
    // outside [data-editor] (i.e. on this exported page) — see index.css.
    expect(a?.className).toContain("bg-chrome-secondary");
    // The look comes from the theme variant, not inline colors.
    expect(a?.style.backgroundColor).toBe("");
  });
});
