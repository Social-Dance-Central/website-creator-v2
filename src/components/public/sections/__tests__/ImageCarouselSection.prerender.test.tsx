// @vitest-environment jsdom
/**
 * The Image carousel on an exported site: the page is prerendered at build time
 * (`react-dom/static` `prerender()`, as in src/entry-server.tsx) and hydrated in the
 * browser. The prerendered strip must not depend on anything only a browser knows (the
 * strip's width, the photos' loaded shapes), and the first client render must be the
 * same markup, or React throws the prerendered HTML away.
 */
import { act } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { hydrateRoot } from "react-dom/client";
import { prerender } from "react-dom/static";
import type { ReactElement } from "react";
import ImageCarouselSection from "../ImageCarouselSection";

const IMAGES = [
  { id: "a", url: "https://cdn.test/a.jpg", altText: "Salsa poster", width: 800, height: 1200 },
  { id: "b", url: "https://cdn.test/b.jpg", altText: "Bachata poster", linkType: "url", linkTarget: "https://example.com/bachata" },
  { id: "c", url: "https://cdn.test/c.jpg", altText: "Kizomba poster", width: 1200, height: 800 },
];

async function prerenderToHtml(el: ReactElement): Promise<string> {
  const { prelude } = await prerender(el);
  return await new Response(prelude as unknown as BodyInit).text();
}

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("ImageCarouselSection prerender", () => {
  it("prerenders every photo flush left with a fixed number of copies", async () => {
    const html = await prerenderToHtml(<ImageCarouselSection images={IMAGES} />);
    const doc = new DOMParser().parseFromString(html, "text/html");
    const track = doc.querySelector('[data-testid="image-carousel-track"]');
    // Not moved yet: no transform in the prerendered markup.
    expect(track?.getAttribute("style") ?? "").not.toContain("transform");
    const slides = [...doc.querySelectorAll("[data-carousel-index]")];
    expect(slides.map((el) => `${el.getAttribute("data-carousel-index") ?? ""}${el.hasAttribute("data-carousel-clone") ? "c" : ""}`))
      .toEqual(["0", "1", "2", "0c", "1c", "2c"]);
    // Stored sizes reserve the real shapes; a photo without one gets the fallback shape.
    expect(slides.slice(0, 3).map((el) => Number.parseFloat((el as HTMLElement).style.aspectRatio).toFixed(2)))
      .toEqual(["0.67", "0.75", "1.50"]);
    // The link is a real anchor in the HTML (it works before any script runs).
    expect(doc.querySelector('a[href="https://example.com/bachata"] img')?.getAttribute("alt")).toBe("Bachata poster");
    expect(doc.querySelectorAll("img[loading='lazy']")).toHaveLength(6);
  });

  it("loads the first photos at once when the strip replaces the hero", async () => {
    const html = await prerenderToHtml(<ImageCarouselSection images={IMAGES} bleed />);
    const doc = new DOMParser().parseFromString(html, "text/html");
    expect(doc.querySelectorAll("img[loading='eager']")).toHaveLength(3);
    // The copies never do.
    expect(doc.querySelectorAll("[data-carousel-clone] img[loading='eager']")).toHaveLength(0);
  });

  it("hydrates the prerendered markup without a mismatch", async () => {
    const element = <ImageCarouselSection images={IMAGES} />;
    const container = document.createElement("div");
    container.innerHTML = await prerenderToHtml(element);
    document.body.appendChild(container);
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const recovered = vi.fn();
    let root: ReturnType<typeof hydrateRoot> | undefined;
    act(() => {
      root = hydrateRoot(container, element, { onRecoverableError: recovered });
    });
    // A mismatch is reported to `onRecoverableError` (React then re-renders on the client).
    expect(recovered).not.toHaveBeenCalled();
    // console.error also carries React's "multiple renderers" notice: this test runs the
    // static and the DOM renderer in one process, which a real page never does.
    expect(errors.mock.calls.filter(([message]) => /hydrat|did not match/i.test(String(message)))).toEqual([]);
    expect(container.querySelectorAll("[data-carousel-index]").length).toBeGreaterThanOrEqual(3);
    act(() => { root?.unmount(); });
  });
});
