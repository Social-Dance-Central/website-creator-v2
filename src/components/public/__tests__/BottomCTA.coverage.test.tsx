/**
 * BottomCTA coverage tests — targets uncovered branches:
 * background style variants (solid/gradient/image/default),
 * button style variants (outline/gradient/solid),
 * animation class variants, onCTAClick callback (inert button path),
 * heading/description defaults and overrides.
 */
import { describe, it, expect, vi } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import { BottomCTA } from "@/components/public/BottomCTA";

// ---------------------------------------------------------------------------
// Heading and description
// ---------------------------------------------------------------------------
describe("BottomCTA — heading and description", () => {
  it("renders the default heading", () => {
    const { getByRole } = render(
      <BottomCTA label="Join" primaryColor="#3b82f6" />,
    );
    expect(getByRole("heading", { name: "Ready to Join?" })).toBeTruthy();
  });

  it("renders a custom heading", () => {
    const { getByRole } = render(
      <BottomCTA label="Join" primaryColor="#3b82f6" heading="Sign Up Today" />,
    );
    expect(getByRole("heading", { name: "Sign Up Today" })).toBeTruthy();
  });

  it("renders the default description", () => {
    const { getByText } = render(
      <BottomCTA label="Join" primaryColor="#3b82f6" />,
    );
    expect(
      getByText("Don't miss out on this amazing experience. Secure your spot now!"),
    ).toBeTruthy();
  });

  it("renders a custom description", () => {
    const { getByText } = render(
      <BottomCTA
        label="Join"
        primaryColor="#3b82f6"
        description="Limited spots available."
      />,
    );
    expect(getByText("Limited spots available.")).toBeTruthy();
  });

  it("renders the button label", () => {
    const { getByText } = render(
      <BottomCTA label="Get Tickets" primaryColor="#3b82f6" />,
    );
    expect(getByText("Get Tickets")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// Background style variants
// ---------------------------------------------------------------------------
describe("BottomCTA — background styles", () => {
  it("applies a solid background color when bgType=solid", () => {
    const { container } = render(
      <BottomCTA
        label="Join"
        primaryColor="#3b82f6"
        bgType="solid"
        bgColor="#1F2937"
      />,
    );
    const section = container.querySelector("section") as HTMLElement;
    expect(section.style.backgroundColor).toBe("rgb(31, 41, 55)");
  });

  it("applies a gradient background when bgType=gradient", () => {
    const { container } = render(
      <BottomCTA
        label="Join"
        primaryColor="#3b82f6"
        bgType="gradient"
        bgGradientStart="#3b82f6"
        bgGradientEnd="#8b5cf6"
      />,
    );
    const section = container.querySelector("section") as HTMLElement;
    expect(section.style.background).toContain("linear-gradient");
  });

  it("renders a BackgroundMedia cover <img> when bgType=image and bgImage is provided", () => {
    const { container } = render(
      <BottomCTA
        label="Join"
        primaryColor="#3b82f6"
        bgType="image"
        bgImage="https://example.com/bg.jpg"
        bgFocal={{ x: 0.2, y: 0.9 }}
      />,
    );
    // The image is now a shared cover-image layer (<img object-cover>) anchored by
    // the stored focal point, not an inline CSS background-image on the <section>.
    const img = container.querySelector("img");
    expect(img?.getAttribute("src")).toContain("example.com/bg.jpg");
    expect(img?.className).toContain("object-cover");
    expect(img?.style.objectPosition).toBe("20% 90%");
    const section = container.querySelector("section") as HTMLElement;
    expect(section.style.backgroundImage).not.toContain("example.com/bg.jpg");
  });

  it("renders the dark overlay when bgType=image and bgImage is set", () => {
    const { container } = render(
      <BottomCTA
        label="Join"
        primaryColor="#3b82f6"
        bgType="image"
        bgImage="https://example.com/bg.jpg"
      />,
    );
    // BackgroundMedia paints a 50% black overlay div (opacity 0.5) over the image.
    const overlay = Array.from(container.querySelectorAll("div")).find(
      (d) => d.style.opacity === "0.5",
    );
    expect(overlay).toBeTruthy();
  });

  it("does not render an overlay div when bgType=image but bgImage is absent", () => {
    const { container } = render(
      <BottomCTA
        label="Join"
        primaryColor="#3b82f6"
        bgType="image"
      />,
    );
    expect(container.querySelector(".bg-black\\/50")).toBeNull();
  });

  it("applies no inline background style for default bgType", () => {
    const { container } = render(
      <BottomCTA
        label="Join"
        primaryColor="#3b82f6"
        bgType="default"
      />,
    );
    const section = container.querySelector("section") as HTMLElement;
    expect(section.style.backgroundColor).toBe("");
    expect(section.style.background).toBe("");
  });
});

// ---------------------------------------------------------------------------
// Button style variants (solid/outline/gradient)
// ---------------------------------------------------------------------------
describe("BottomCTA — button styles", () => {
  it("renders a solid-style button (anchor) with backgroundColor set", () => {
    const { container } = render(
      <BottomCTA
        label="Join"
        ctaType="url"
        ctaTarget="https://example.com"
        primaryColor="#3b82f6"
        buttonStyle="solid"
      />,
    );
    const a = container.querySelector("a") as HTMLElement;
    expect(a.style.backgroundColor).toBeTruthy();
  });

  it("renders an outline-style button with transparent background", () => {
    const { container } = render(
      <BottomCTA
        label="Join"
        ctaType="url"
        ctaTarget="https://example.com"
        primaryColor="#3b82f6"
        buttonStyle="outline"
      />,
    );
    const a = container.querySelector("a") as HTMLElement;
    expect(a.style.backgroundColor).toBe("transparent");
  });

  it("renders a gradient-style button with linear-gradient background", () => {
    const { container } = render(
      <BottomCTA
        label="Join"
        ctaType="url"
        ctaTarget="https://example.com"
        primaryColor="#3b82f6"
        buttonStyle="gradient"
        gradientStart="#3b82f6"
        gradientEnd="#8b5cf6"
      />,
    );
    const a = container.querySelector("a") as HTMLElement;
    expect(a.style.background).toContain("linear-gradient");
  });

  it("renders gradient-style with primaryColor as start when gradientStart is absent", () => {
    const { container } = render(
      <BottomCTA
        label="Join"
        ctaType="url"
        ctaTarget="https://example.com"
        primaryColor="#3b82f6"
        buttonStyle="gradient"
        gradientEnd="#8b5cf6"
      />,
    );
    const a = container.querySelector("a") as HTMLElement;
    expect(a.style.background).toContain("linear-gradient");
  });
});

// ---------------------------------------------------------------------------
// Animation classes
// ---------------------------------------------------------------------------
describe("BottomCTA — animation classes", () => {
  it("applies animate-pulse-glow by default (pulse-glow animationType)", () => {
    const { container } = render(
      <BottomCTA
        label="Join"
        ctaType="url"
        ctaTarget="https://example.com"
        primaryColor="#3b82f6"
        animationType="pulse-glow"
      />,
    );
    const a = container.querySelector("a")!;
    expect(a.className).toContain("animate-pulse-glow");
  });

  it("applies animate-pulse for pulse animationType", () => {
    const { container } = render(
      <BottomCTA
        label="Join"
        ctaType="url"
        ctaTarget="https://example.com"
        primaryColor="#3b82f6"
        animationType="pulse"
      />,
    );
    const a = container.querySelector("a")!;
    expect(a.className).toContain("animate-pulse");
  });

  it("applies animate-bounce for bounce animationType", () => {
    const { container } = render(
      <BottomCTA
        label="Join"
        ctaType="url"
        ctaTarget="https://example.com"
        primaryColor="#3b82f6"
        animationType="bounce"
      />,
    );
    const a = container.querySelector("a")!;
    expect(a.className).toContain("animate-bounce");
  });

  it("applies no animation class for none animationType", () => {
    const { container } = render(
      <BottomCTA
        label="Join"
        ctaType="url"
        ctaTarget="https://example.com"
        primaryColor="#3b82f6"
        animationType="none"
      />,
    );
    const a = container.querySelector("a")!;
    expect(a.className).not.toContain("animate-");
  });

  it("applies animate-heartbeat for heartbeat animationType", () => {
    const { container } = render(
      <BottomCTA
        label="Join"
        ctaType="url"
        ctaTarget="https://example.com"
        primaryColor="#3b82f6"
        animationType="heartbeat"
      />,
    );
    const a = container.querySelector("a")!;
    expect(a.className).toContain("animate-heartbeat");
  });
});

// ---------------------------------------------------------------------------
// Inert button path (no anchor) — onCTAClick callback
// ---------------------------------------------------------------------------
describe("BottomCTA — inert button (no anchor target)", () => {
  it("renders a button element when no ctaTarget is provided", () => {
    const { container } = render(
      <BottomCTA label="Join" primaryColor="#3b82f6" />,
    );
    // No anchor — should render a button
    expect(container.querySelector("a")).toBeNull();
    expect(container.querySelector("button")).not.toBeNull();
  });

  it("calls onCTAClick when the inert button is clicked", () => {
    const onCTAClick = vi.fn();
    const { container } = render(
      <BottomCTA
        label="Join"
        primaryColor="#3b82f6"
        onCTAClick={onCTAClick}
      />,
    );
    const btn = container.querySelector("button")!;
    fireEvent.click(btn);
    expect(onCTAClick).toHaveBeenCalledTimes(1);
  });
});

// ---------------------------------------------------------------------------
// Anchor path (with valid ctaTarget)
// ---------------------------------------------------------------------------
describe("BottomCTA — anchor CTA", () => {
  it("renders an anchor element when ctaType=url and ctaTarget is valid", () => {
    const { container } = render(
      <BottomCTA
        label="Visit Site"
        ctaType="url"
        ctaTarget="https://example.com"
        primaryColor="#3b82f6"
      />,
    );
    const a = container.querySelector("a");
    expect(a).not.toBeNull();
    expect(a?.getAttribute("href")).toBe("https://example.com");
  });

  it("sets target=_blank and rel=noopener noreferrer on external links", () => {
    const { container } = render(
      <BottomCTA
        label="Visit"
        ctaType="url"
        ctaTarget="https://external.com"
        primaryColor="#3b82f6"
      />,
    );
    const a = container.querySelector("a");
    expect(a?.getAttribute("target")).toBe("_blank");
    expect(a?.getAttribute("rel")).toBe("noopener noreferrer");
  });
});
