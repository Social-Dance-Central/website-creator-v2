import { describe, it, expect, vi, afterEach } from "vitest";
import { act, render, cleanup, fireEvent } from "@testing-library/react";
import TestimonialsSection from "../TestimonialsSection";
import type { PublicTestimonial } from "@/lib/public/section-items";

const items: PublicTestimonial[] = [
  { authorName: "Ana", quote: "Uno" },
  { authorName: "Beto", quote: "Dos" },
  { authorName: "Caro", quote: "Tres" },
];

/** Stub matchMedia (jsdom has none by default). `reduce` = prefers-reduced-motion on. */
function stubMatchMedia(reduce: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: reduce && query.includes("reduced-motion"),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
    onchange: null,
  }));
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  // @ts-expect-error reset the stub between tests
  delete window.matchMedia;
});

describe("TestimonialsSection — carousel", () => {
  it("falls back to the static grid by default (no displayMode)", () => {
    const { container } = render(<TestimonialsSection testimonials={items} />);
    expect(container.querySelector(".grid")).not.toBeNull();
    expect(container.querySelector('[aria-roledescription="carousel"]')).toBeNull();
  });

  it("renders a carousel region with all cards present (SSR/SEO-safe)", () => {
    stubMatchMedia(false);
    const { container, getByText } = render(
      <TestimonialsSection testimonials={items} displayMode="carousel" />,
    );
    expect(container.querySelector('[aria-roledescription="carousel"]')).not.toBeNull();
    // Every card stays in the DOM, even the inactive ones.
    expect(getByText("Ana")).toBeTruthy();
    expect(getByText("Beto")).toBeTruthy();
    expect(getByText("Caro")).toBeTruthy();
  });

  it("auto-advances the active slide on the timer", () => {
    stubMatchMedia(false);
    vi.useFakeTimers();
    const { container } = render(
      <TestimonialsSection testimonials={items} displayMode="carousel" rotationSeconds={5} />,
    );
    const slides = () => Array.from(container.querySelectorAll('[aria-roledescription="slide"]'));
    expect(slides()[0]?.getAttribute("aria-hidden")).toBe("false");

    act(() => { vi.advanceTimersByTime(5000); });
    expect(slides()[0]?.getAttribute("aria-hidden")).toBe("true");
    expect(slides()[1]?.getAttribute("aria-hidden")).toBe("false");
  });

  it("does NOT auto-advance under prefers-reduced-motion", () => {
    stubMatchMedia(true);
    vi.useFakeTimers();
    const { container } = render(
      <TestimonialsSection testimonials={items} displayMode="carousel" rotationSeconds={5} />,
    );
    const slides = () => Array.from(container.querySelectorAll('[aria-roledescription="slide"]'));
    act(() => { vi.advanceTimersByTime(20000); });
    // Still on the first slide.
    expect(slides()[0]?.getAttribute("aria-hidden")).toBe("false");
  });

  it("pauses auto-advance on hover", () => {
    stubMatchMedia(false);
    vi.useFakeTimers();
    const { container } = render(
      <TestimonialsSection testimonials={items} displayMode="carousel" rotationSeconds={5} />,
    );
    const region = container.querySelector('[aria-roledescription="carousel"]');
    expect(region).not.toBeNull();
    act(() => { fireEvent.mouseEnter(region as Element); });
    act(() => { vi.advanceTimersByTime(20000); });
    const slides = Array.from(container.querySelectorAll('[aria-roledescription="slide"]'));
    expect(slides[0]?.getAttribute("aria-hidden")).toBe("false");
  });

  it("advances with the next-review control", () => {
    stubMatchMedia(false);
    const { container, getByLabelText } = render(
      <TestimonialsSection testimonials={items} displayMode="carousel" autoRotate={false} />,
    );
    fireEvent.click(getByLabelText("Next review"));
    const slides = Array.from(container.querySelectorAll('[aria-roledescription="slide"]'));
    expect(slides[1]?.getAttribute("aria-hidden")).toBe("false");
  });
});

describe("TestimonialsSection — rating badge", () => {
  it("renders the badge with rating and count above the cards", () => {
    const { getByText } = render(
      <TestimonialsSection
        testimonials={items}
        badge={{ rating: 4.9, count: 166, label: "reviews on Google" }}
      />,
    );
    expect(getByText("4.9")).toBeTruthy();
    expect(getByText(/166 reviews on Google/)).toBeTruthy();
  });

  it("wraps the badge in a link when an href is provided", () => {
    const { container } = render(
      <TestimonialsSection
        testimonials={items}
        badge={{ rating: 4.9, count: 10, label: "reviews", href: "https://maps.google/x" }}
      />,
    );
    const link = container.querySelector('a[href="https://maps.google/x"]');
    expect(link).not.toBeNull();
    expect(link?.getAttribute("rel")).toContain("noopener");
  });
});
