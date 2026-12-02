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

/** Index of the active slide(s). */
function activeIds(container: HTMLElement): number[] {
  return [...container.querySelectorAll<HTMLElement>("[data-testid='hero-carousel-slide']")]
    .map((el, i) => (el.dataset.active === "true" ? i : -1))
    .filter((i) => i >= 0);
}

function renderCarousel(slides: HeroSlide[]) {
  return render(
    <HeroCarousel slides={slides} fallbackAlt="Fest" overlayOpacity={0} overlayColor="#000" blur={0}>
      {(bg) => <section>{bg}<a href="#t">Over the images</a></section>}
    </HeroCarousel>,
  );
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
  it("rotates the images as a background behind the hero content", () => {
    const { container } = renderCarousel(SLIDES);
    expect(activeIds(container)).toEqual([0]);
    expect(screen.getByRole("img", { name: "Festival A poster" })).toBeTruthy();
    // Content renders over the images.
    expect(screen.getByText("Over the images")).toBeTruthy();
    // Each image is a cover background layer.
    expect(container.querySelector("[data-testid='hero-carousel-slide'] img")?.className).toContain("object-cover");

    act(() => { vi.advanceTimersByTime(HERO_CAROUSEL_INTERVAL_MS); });
    expect(activeIds(container)).toEqual([1]);
    expect(screen.getByRole("img", { name: "Festival B poster" })).toBeTruthy();

    act(() => { vi.advanceTimersByTime(HERO_CAROUSEL_INTERVAL_MS); });
    expect(activeIds(container)).toEqual([0]);
  });

  it("sizes the hero by the first image at full width, never capped", () => {
    const { container } = renderCarousel(SLIDES);
    const sizer = container.querySelector("[data-testid='hero-carousel-sizer']");
    expect(sizer?.className).toContain("invisible");
    const img = sizer?.querySelector("img");
    expect(img?.getAttribute("src")).toContain("poster-a.jpg");
    expect(img?.className).toContain("w-full");
    expect(img?.className).toContain("h-auto");
    expect(img?.className ?? "").not.toMatch(/max-h-/);
  });

  it("changes image with the arrows and dots", () => {
    const { container } = renderCarousel(SLIDES);
    fireEvent.click(screen.getByRole("button", { name: "Next image" }));
    expect(activeIds(container)).toEqual([1]);
    fireEvent.click(screen.getByRole("button", { name: "Previous image" }));
    expect(activeIds(container)).toEqual([0]);
    fireEvent.click(screen.getByRole("button", { name: "2 of 2" }));
    expect(activeIds(container)).toEqual([1]);
    expect(screen.getByRole("button", { name: "2 of 2" }).getAttribute("aria-current")).toBe("true");
  });

  it("keeps moving while the pointer is over the hero (it fills the screen)", () => {
    const { container } = renderCarousel(SLIDES);
    fireEvent.mouseEnter(screen.getByRole("region"));
    fireEvent.mouseOver(screen.getByRole("region"));
    act(() => { vi.advanceTimersByTime(HERO_CAROUSEL_INTERVAL_MS); });
    expect(activeIds(container)).toEqual([1]);
  });

  it("keeps moving after a mouse click on an arrow, pauses for keyboard focus", () => {
    const { container } = renderCarousel(SLIDES);
    const next = screen.getByRole("button", { name: "Next image" });
    const matches = vi.spyOn(Element.prototype, "matches");

    // Mouse click: focus is not :focus-visible → no pause.
    matches.mockImplementation(() => false);
    fireEvent.focus(next);
    fireEvent.click(next);
    expect(activeIds(container)).toEqual([1]);
    act(() => { vi.advanceTimersByTime(HERO_CAROUSEL_INTERVAL_MS); });
    expect(activeIds(container)).toEqual([0]);

    // Keyboard focus (:focus-visible) → paused until focus leaves.
    fireEvent.blur(next);
    matches.mockImplementation((sel: string) => sel === ":focus-visible");
    fireEvent.focus(next);
    act(() => { vi.advanceTimersByTime(HERO_CAROUSEL_INTERVAL_MS * 3); });
    expect(activeIds(container)).toEqual([0]);
    fireEvent.blur(next, { relatedTarget: document.body });
    act(() => { vi.advanceTimersByTime(HERO_CAROUSEL_INTERVAL_MS); });
    expect(activeIds(container)).toEqual([1]);
  });

  it("never moves by itself when the visitor asks for reduced motion", () => {
    setReducedMotion(true);
    const { container } = renderCarousel(SLIDES);
    act(() => { vi.advanceTimersByTime(HERO_CAROUSEL_INTERVAL_MS * 3); });
    expect(activeIds(container)).toEqual([0]);
  });

  it("changes image on a horizontal swipe, not on a tap", () => {
    const { container } = renderCarousel(SLIDES);
    const region = screen.getByRole("region");
    fireEvent.pointerDown(region, { clientX: 300 });
    fireEvent.pointerUp(region, { clientX: 200 });
    expect(activeIds(container)).toEqual([1]);
    fireEvent.pointerDown(region, { clientX: 300 });
    fireEvent.pointerUp(region, { clientX: 290 });
    expect(activeIds(container)).toEqual([1]);
  });

  it("renders one image with no controls", () => {
    renderCarousel([SLIDES[0]!]);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("region")).toBeNull();
    expect(screen.getByRole("img", { name: "Festival A poster" })).toBeTruthy();
  });

  it("falls back to the page title as the image description", () => {
    renderCarousel([{ id: "x", image: SLIDES[0]!.image }]);
    expect(screen.getByRole("img", { name: "Fest" })).toBeTruthy();
  });
});

describe("HeroSection — image carousel", () => {
  it("keeps the layout over the images: logo/title/tagline toggles and buttons", () => {
    const { container } = render(<Harness page={carouselPage()} />);
    expect(container.querySelector("[data-testid='hero-carousel']")).not.toBeNull();
    expect(container.querySelectorAll("[data-testid='hero-carousel-slide']")).toHaveLength(2);
    const h1 = container.querySelector("h1");
    expect(h1?.textContent).toBe("Bachata Festival");
    expect(h1?.className).not.toContain("sr-only");
    expect(container.textContent).toContain("A tagline");
    // The button is inside the hero section, on top of the images.
    const section = container.querySelector("[data-testid='hero-carousel'] section");
    expect(section?.textContent).toContain("Buy Ticket");
    // The layout fills the image-sized box instead of the hero-height min-height.
    expect(section?.className).toContain("flex-1");
    expect(section?.className).not.toContain("min-h-screen");
  });

  it("hides the title visually (still a heading) when the title toggle is off", () => {
    const { container } = render(<Harness page={carouselPage({ show_hero_title: false, show_hero_tagline: false })} />);
    expect(container.querySelector("h1")?.className).toContain("sr-only");
    expect(screen.getByText("Buy Ticket")).toBeTruthy();
  });

  it("falls back to the normal hero when no image is usable", () => {
    const { container } = render(
      <Harness page={carouselPage({ hero_slides: [{ id: "e", image: " " }] })} />,
    );
    expect(container.querySelector("[data-testid='hero-carousel']")).toBeNull();
    expect(container.textContent).toContain("A tagline");
  });

  it("does not show a carousel for another background type even with images saved", () => {
    const { container } = render(<Harness page={carouselPage({ hero_background_type: "image" })} />);
    expect(container.querySelector("[data-testid='hero-carousel']")).toBeNull();
  });

  it("is not used by the minimal layout (no media)", () => {
    const { container } = render(<Harness page={carouselPage({ hero_layout: "minimal" })} />);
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
