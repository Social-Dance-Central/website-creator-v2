import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { HeroSection } from "@/components/public/hero/HeroSection";
import { HeroCarousel, HERO_CAROUSEL_INTERVAL_MS } from "@/components/public/hero/HeroCarousel";
import { useEffectiveColors } from "@/hooks/public/use-effective-colors";
import { isHeroEffectivelyVisible } from "@/lib/public/hero-visibility";
import type { HeroSlide, Page, StyleSettings } from "@/types";

const STYLE: StyleSettings = {
  animationStyle: "none",
  animationSpeed: "normal",
  ctaAnimationType: "none",
  floatingCtaAnimationType: "none",
  bottomCtaAnimationType: "none",
  sectionAnimationType: "none",
  cardBorderRadius: "md",
  cardShadowIntensity: "normal",
  gradientDirection: "to-br",
  buttonStyle: "solid",
  buttonAnimationType: "none",
  buttonAnimationDefault: false,
  fontHeading: "Inter",
  fontBody: "Inter",
};

const SLIDES: HeroSlide[] = [
  { id: "a", image: "https://media.socialdancecentral.com/pages/x/media/poster-a.jpg", alt: "Festival A poster" },
  { id: "b", image: "https://media.socialdancecentral.com/pages/x/media/poster-b.jpg", alt: "Festival B poster" },
];

function setReducedMotion(reduce: boolean) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: reduce && query.includes("prefers-reduced-motion"),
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

function activeIds(container: HTMLElement): string[] {
  return [...container.querySelectorAll<HTMLElement>("[data-testid='hero-carousel-slide']")]
    .filter((el) => el.dataset.active === "true")
    .map((el) => el.querySelector("img")?.getAttribute("alt") ?? "");
}

function Harness({ page }: { page: Page }) {
  const effectiveColors = useEffectiveColors(page);
  return <HeroSection page={page} effectiveColors={effectiveColors} styleSettings={STYLE} />;
}

function carouselPage(extra: Partial<Page> = {}): Page {
  return {
    id: "p1",
    owner_id: "o1",
    title: "Bachata Festival",
    tagline: "A tagline",
    hero_background_type: "carousel",
    hero_slides: SLIDES,
    main_cta_label: "Buy Ticket",
    main_cta_type: "url",
    main_cta_target: "https://example.com/tickets",
    ...extra,
  } as Page;
}

beforeEach(() => {
  vi.useFakeTimers();
  setReducedMotion(false);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("HeroCarousel", () => {
  it("shows the first poster whole and moves on by itself", () => {
    const { container } = render(<HeroCarousel slides={SLIDES} fallbackAlt="Fest" />);
    expect(activeIds(container)).toEqual(["Festival A poster"]);
    // Shown whole and edge to edge: full width, natural height, no height cap.
    const imgClass = container.querySelector("img")?.className ?? "";
    expect(imgClass).toContain("w-full");
    expect(imgClass).toContain("h-auto");
    expect(imgClass).not.toMatch(/max-h-|object-cover/);

    act(() => { vi.advanceTimersByTime(HERO_CAROUSEL_INTERVAL_MS); });
    expect(activeIds(container)).toEqual(["Festival B poster"]);

    act(() => { vi.advanceTimersByTime(HERO_CAROUSEL_INTERVAL_MS); });
    expect(activeIds(container)).toEqual(["Festival A poster"]);
  });

  it("changes slide with the arrows and dots", () => {
    const { container } = render(<HeroCarousel slides={SLIDES} fallbackAlt="Fest" />);
    fireEvent.click(screen.getByRole("button", { name: "Next image" }));
    expect(activeIds(container)).toEqual(["Festival B poster"]);
    fireEvent.click(screen.getByRole("button", { name: "Previous image" }));
    expect(activeIds(container)).toEqual(["Festival A poster"]);
    fireEvent.click(screen.getByRole("button", { name: "2 of 2" }));
    expect(activeIds(container)).toEqual(["Festival B poster"]);
    expect(screen.getByRole("button", { name: "2 of 2" }).getAttribute("aria-current")).toBe("true");
  });

  it("pauses while the pointer is over it", () => {
    const { container } = render(<HeroCarousel slides={SLIDES} fallbackAlt="Fest" />);
    fireEvent.mouseEnter(screen.getByRole("region"));
    act(() => { vi.advanceTimersByTime(HERO_CAROUSEL_INTERVAL_MS * 3); });
    expect(activeIds(container)).toEqual(["Festival A poster"]);
    fireEvent.mouseLeave(screen.getByRole("region"));
    act(() => { vi.advanceTimersByTime(HERO_CAROUSEL_INTERVAL_MS); });
    expect(activeIds(container)).toEqual(["Festival B poster"]);
  });

  it("never moves by itself when the visitor asks for reduced motion", () => {
    setReducedMotion(true);
    const { container } = render(<HeroCarousel slides={SLIDES} fallbackAlt="Fest" />);
    act(() => { vi.advanceTimersByTime(HERO_CAROUSEL_INTERVAL_MS * 3); });
    expect(activeIds(container)).toEqual(["Festival A poster"]);
  });

  it("changes slide on a horizontal swipe", () => {
    const { container } = render(<HeroCarousel slides={SLIDES} fallbackAlt="Fest" />);
    const track = container.querySelector("[data-testid='hero-carousel-slide']")!.parentElement!;
    fireEvent.pointerDown(track, { clientX: 300 });
    fireEvent.pointerUp(track, { clientX: 200 });
    expect(activeIds(container)).toEqual(["Festival B poster"]);
    // A small movement is a tap, not a swipe.
    fireEvent.pointerDown(track, { clientX: 300 });
    fireEvent.pointerUp(track, { clientX: 290 });
    expect(activeIds(container)).toEqual(["Festival B poster"]);
  });

  it("renders one poster with no controls", () => {
    render(<HeroCarousel slides={[SLIDES[0]!]} fallbackAlt="Fest" />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("region")).toBeNull();
    expect(screen.getByAltText("Festival A poster")).toBeTruthy();
  });

  it("falls back to the page title as alt text", () => {
    render(<HeroCarousel slides={[{ id: "x", image: SLIDES[0]!.image }]} fallbackAlt="Fest" />);
    expect(screen.getByAltText("Fest")).toBeTruthy();
  });
});

describe("HeroSection — poster carousel", () => {
  it("replaces the layout: posters, the title as screen-reader h1, and the buttons below", () => {
    const { container } = render(<Harness page={carouselPage()} />);
    expect(container.querySelector("[data-testid='hero-carousel']")).not.toBeNull();
    const h1 = container.querySelector("h1");
    expect(h1?.textContent).toBe("Bachata Festival");
    expect(h1?.className).toContain("sr-only");
    // Tagline is in the poster, not over it.
    expect(container.textContent).not.toContain("A tagline");
    expect(screen.getByText("Buy Ticket")).toBeTruthy();
    expect(container.querySelectorAll("[data-testid='hero-carousel-slide']")).toHaveLength(2);
  });

  it("skips posters with no image and falls back to the normal layout when none is left", () => {
    const { container } = render(
      <Harness page={carouselPage({ hero_slides: [{ id: "e", image: " " }] })} />,
    );
    expect(container.querySelector("[data-testid='hero-carousel']")).toBeNull();
    expect(container.textContent).toContain("A tagline");
  });

  it("does not show a carousel for another background type even with slides saved", () => {
    const { container } = render(<Harness page={carouselPage({ hero_background_type: "image" })} />);
    expect(container.querySelector("[data-testid='hero-carousel']")).toBeNull();
  });
});

describe("isHeroEffectivelyVisible — poster carousel", () => {
  const hiddenText = {
    show_hero_title: false,
    show_hero_tagline: false,
    show_hero_location: false,
    show_hero_dates: false,
    show_hero_buttons: false,
  };

  it("counts the posters as visible content even with every text flag off", () => {
    expect(isHeroEffectivelyVisible(carouselPage(hiddenText))).toBe(true);
  });

  it("is not visible when the carousel has no usable poster", () => {
    expect(isHeroEffectivelyVisible(carouselPage({ ...hiddenText, hero_slides: [] }))).toBe(false);
  });
});
