import { describe, it, expect, vi, beforeAll } from "vitest";
import { render } from "@testing-library/react";
import { HeroBackground } from "@/components/public/hero/HeroBackground";
import { HeroMediaCard } from "@/components/public/hero/HeroMediaCard";
import type { Page } from "@/types";

beforeAll(() => {
  if (!window.matchMedia) {
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
  }
});

const PAGE = { hero_background_type: "image" } as unknown as Page;

describe("HeroBackground — mobile image", () => {
  it("emits a scoped media query overriding #hero-bg-image below 768px", () => {
    const { container } = render(
      <HeroBackground
        page={PAGE}
        effectiveHeroImage="https://cdn.example/desktop.jpg"
        effectiveHeroImageMobile="https://cdn.example/mobile.jpg"
        effectiveColorHeroOverlay="rgba(0,0,0,0.5)"
        effectiveColorPrimary="#000"
        effectiveColorGradientEnd="#111"
        getGradientStyle={(a, b) => `linear-gradient(${a}, ${b})`}
      />,
    );
    // Desktop image is inline on the bg div.
    const bgDiv = container.querySelector("#hero-bg-image");
    expect(bgDiv?.getAttribute("style")).toContain("https://cdn.example/desktop.jpg");
    // Mobile override lives in a scoped <style>.
    const style = container.querySelector("style");
    expect(style?.textContent).toContain("@media (max-width: 767.98px)");
    expect(style?.textContent).toContain("#hero-bg-image{");
    expect(style?.textContent).toContain('url("https://cdn.example/mobile.jpg")');
  });

  it("emits no <style> when no mobile image is set", () => {
    const { container } = render(
      <HeroBackground
        page={PAGE}
        effectiveHeroImage="https://cdn.example/desktop.jpg"
        effectiveColorHeroOverlay="rgba(0,0,0,0.5)"
        effectiveColorPrimary="#000"
        effectiveColorGradientEnd="#111"
        getGradientStyle={(a, b) => `linear-gradient(${a}, ${b})`}
      />,
    );
    expect(container.querySelector("style")).toBeNull();
  });
});

describe("HeroMediaCard — mobile image", () => {
  it("wraps the img in a <picture> with a mobile <source> below 768px", () => {
    const { container } = render(
      <HeroMediaCard
        page={{ hero_background_type: "image", title: "Hi" } as unknown as Page}
        effectiveHeroImage="https://cdn.example/desktop.jpg"
        effectiveHeroImageMobile="https://cdn.example/mobile.jpg"
        effectiveColorAccent="#f00"
        animationStyle="none"
        getAnimationSpeedClass={() => ""}
        hasMedia={true}
      />,
    );
    const source = container.querySelector("picture > source");
    expect(source?.getAttribute("media")).toBe("(max-width: 767.98px)");
    expect(source?.getAttribute("srcset")).toBe("https://cdn.example/mobile.jpg");
    // Desktop img is the <picture> fallback.
    expect(container.querySelector("picture > img")?.getAttribute("src")).toBe(
      "https://cdn.example/desktop.jpg",
    );
  });

  it("renders a bare img (no <source>) when no mobile image is set", () => {
    const { container } = render(
      <HeroMediaCard
        page={{ hero_background_type: "image", title: "Hi" } as unknown as Page}
        effectiveHeroImage="https://cdn.example/desktop.jpg"
        effectiveColorAccent="#f00"
        animationStyle="none"
        getAnimationSpeedClass={() => ""}
        hasMedia={true}
      />,
    );
    expect(container.querySelector("picture > source")).toBeNull();
    expect(container.querySelector("img")?.getAttribute("src")).toBe(
      "https://cdn.example/desktop.jpg",
    );
  });
});
