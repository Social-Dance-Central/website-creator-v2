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

const MEDIA_HERO =
  "https://media.socialdancecentral.com/pages/abc/DSC05094.jpg";

function renderHero(props: Partial<Parameters<typeof HeroBackground>[0]> = {}) {
  return render(
    <HeroBackground
      page={PAGE}
      effectiveHeroImage="https://cdn.example/desktop.jpg"
      effectiveColorHeroOverlay="rgba(0,0,0,0.5)"
      effectiveColorPrimary="#000"
      effectiveColorGradientEnd="#111"
      getGradientStyle={(a, b) => `linear-gradient(${a}, ${b})`}
      {...props}
    />,
  );
}

describe("HeroBackground — mobile image", () => {
  it("swaps in the mobile image via a second stacked <img> below 768px (each with its own focal)", () => {
    const { container } = renderHero({
      effectiveHeroImageMobile: "https://cdn.example/mobile.jpg",
    });
    const imgs = container.querySelectorAll("img");
    // Two stacked layers: desktop (≥ md) + mobile (< md). A single <picture>
    // <source media> can only swap the src, not the <img>'s object-position, so
    // each breakpoint gets its own <img> to carry an independent focal crop.
    expect(imgs).toHaveLength(2);
    const desktop = imgs[0]!;
    const mobile = imgs[1]!;
    expect(desktop.getAttribute("src")).toBe("https://cdn.example/desktop.jpg");
    expect(desktop.className).toContain("hidden md:block");
    expect(mobile.getAttribute("src")).toBe("https://cdn.example/mobile.jpg");
    expect(mobile.className).toContain("block md:hidden");
    // No JS, no injected <style> — the swap is pure Tailwind visibility.
    expect(container.querySelector("style")).toBeNull();
  });

  it("renders a bare <picture> (no <source>) when no mobile image is set", () => {
    const { container } = renderHero();
    expect(container.querySelector("picture > source")).toBeNull();
    expect(container.querySelector("picture > img")?.getAttribute("src")).toBe(
      "https://cdn.example/desktop.jpg",
    );
    expect(container.querySelector("style")).toBeNull();
  });
});

describe("HeroBackground — media-CDN variants", () => {
  it("serves precomputed AVIF/WebP variants, never a /cdn-cgi/image/ transform", () => {
    const { container } = renderHero({ effectiveHeroImage: MEDIA_HERO });
    const html = container.innerHTML;
    // AVIF-first precomputed variant sources, snapped onto the ladder.
    const avif = container.querySelector('picture > source[type="image/avif"]');
    expect(avif?.getAttribute("srcset")).toContain(".v2.avif");
    // The <img> fallback is a precomputed variant, not the raw original.
    expect(container.querySelector("picture > img")?.getAttribute("src")).toContain(
      ".v2.webp",
    );
    // Regression guard: the hero must not depend on the Cloudflare runtime transform.
    expect(html).not.toContain("/cdn-cgi/image/");
  });

  it("keeps the blur/scale wrapper around the image", () => {
    const { container } = renderHero({
      effectiveHeroImage: MEDIA_HERO,
      page: { hero_background_type: "image", hero_blur: 4 } as unknown as Page,
    });
    const wrapper = container.querySelector("picture")?.parentElement;
    const style = wrapper?.getAttribute("style") ?? "";
    expect(style).toContain("scale(1.1)");
    expect(style).toContain("blur(4px)");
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
