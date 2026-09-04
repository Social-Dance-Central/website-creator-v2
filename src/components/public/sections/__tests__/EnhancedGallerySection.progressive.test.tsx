import { describe, it, expect, beforeAll } from "vitest";
import { render } from "@testing-library/react";
import EnhancedGallerySection from "../EnhancedGallerySection";
import GallerySection from "../GallerySection";

// No-op IntersectionObserver: present (so the hook windows instead of falling
// back to "render all"), but never fires — so the initial batch is what renders.
beforeAll(() => {
  Object.defineProperty(globalThis, "IntersectionObserver", {
    writable: true,
    configurable: true,
    value: class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  });
});

const manyImages = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ url: `https://example.com/${String(i)}.jpg`, altText: `Image ${String(i)}` }));

describe("EnhancedGallerySection — layout reservation & decode hints", () => {
  it("reserves an aspect ratio and decodes async for non-cover images", () => {
    const { getAllByRole } = render(
      <EnhancedGallerySection
        images={[{ url: "https://example.com/a.jpg", altText: "A", width: 800, height: 600 }]}
        layout="grid"
        imageFit="contain"
      />,
    );
    const img = getAllByRole("img")[0] as HTMLImageElement;
    expect(img.style.aspectRatio).toBe("800 / 600");
    expect(img.getAttribute("decoding")).toBe("async");
  });

  it("falls back to a square ratio when image dimensions are unknown", () => {
    const { getAllByRole } = render(
      <EnhancedGallerySection
        images={[{ url: "https://example.com/a.jpg", altText: "A" }]}
        layout="grid"
        imageFit="contain"
      />,
    );
    const img = getAllByRole("img")[0] as HTMLImageElement;
    expect(img.style.aspectRatio).toBe("1 / 1");
  });
});

describe("EnhancedGallerySection — windowing", () => {
  it("renders only the initial batch (60) for a large grid, not all images", () => {
    const { getAllByRole } = render(
      <EnhancedGallerySection images={manyImages(100)} layout="grid" />,
    );
    expect(getAllByRole("img")).toHaveLength(60);
  });

  it("does not window the strip layout (all images render)", () => {
    const { getAllByRole } = render(
      <EnhancedGallerySection images={manyImages(100)} layout="strip" />,
    );
    expect(getAllByRole("img")).toHaveLength(100);
  });
});

describe("GallerySection — windowing & decode hints", () => {
  it("renders only the initial batch (60) for a large grid", () => {
    const { getAllByRole } = render(<GallerySection images={manyImages(100)} />);
    expect(getAllByRole("img")).toHaveLength(60);
  });

  it("sets decoding=async on thumbnails", () => {
    const { getAllByRole } = render(<GallerySection images={manyImages(3)} />);
    for (const img of getAllByRole("img")) {
      expect(img.getAttribute("decoding")).toBe("async");
    }
  });
});
