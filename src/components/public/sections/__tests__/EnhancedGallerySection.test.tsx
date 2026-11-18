import { describe, it, expect, beforeAll } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import EnhancedGallerySection from "../EnhancedGallerySection";

beforeAll(() => {
  if (!("IntersectionObserver" in globalThis)) {
    Object.defineProperty(globalThis, "IntersectionObserver", {
      writable: true,
      value: class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    });
  }
});

const IMAGES = [
  { url: "https://example.com/photo1.jpg", altText: "Photo 1", caption: "First photo" },
  { url: "https://example.com/photo2.jpg", altText: "Photo 2" },
  { url: "https://example.com/photo3.jpg", altText: "Photo 3" },
];

describe("EnhancedGallerySection — empty state", () => {
  it("renders the empty state message when images is undefined", () => {
    const { getByText } = render(<EnhancedGallerySection />);
    expect(getByText("No images added yet")).toBeTruthy();
  });

  it("renders the empty state message when images is an empty array", () => {
    const { getByText } = render(<EnhancedGallerySection images={[]} />);
    expect(getByText("No images added yet")).toBeTruthy();
  });
});

describe("EnhancedGallerySection — strip layout (default)", () => {
  it("renders an img for each image in strip layout", () => {
    const { getAllByRole } = render(
      <EnhancedGallerySection images={IMAGES} layout="strip" />,
    );
    expect(getAllByRole("img")).toHaveLength(IMAGES.length);
  });

  it("renders scroll-left / scroll-right strip buttons", () => {
    const { getByLabelText } = render(
      <EnhancedGallerySection images={IMAGES} layout="strip" />,
    );
    expect(getByLabelText("Scroll left")).toBeTruthy();
    expect(getByLabelText("Scroll right")).toBeTruthy();
  });

  it("renders captions in the strip when showCaptions is true and caption is set", () => {
    const { getByText } = render(
      <EnhancedGallerySection images={IMAGES} layout="strip" showCaptions={true} />,
    );
    expect(getByText("First photo")).toBeTruthy();
  });
});

describe("EnhancedGallerySection — grid layout", () => {
  it("renders all images in grid layout", () => {
    const { getAllByRole } = render(
      <EnhancedGallerySection images={IMAGES} layout="grid" />,
    );
    expect(getAllByRole("img")).toHaveLength(IMAGES.length);
  });
});

describe("EnhancedGallerySection — masonry layout", () => {
  it("renders all images in masonry layout", () => {
    const { getAllByRole } = render(
      <EnhancedGallerySection images={IMAGES} layout="masonry" columns={2} />,
    );
    expect(getAllByRole("img")).toHaveLength(IMAGES.length);
  });
});

describe("EnhancedGallerySection — justified layout", () => {
  it("renders all images in justified layout", () => {
    const { getAllByRole } = render(
      <EnhancedGallerySection images={IMAGES} layout="justified" />,
    );
    expect(getAllByRole("img")).toHaveLength(IMAGES.length);
  });
});

describe("EnhancedGallerySection — lightbox", () => {
  it("opens the lightbox when an image in the grid is clicked", () => {
    const { container, getByLabelText } = render(
      <EnhancedGallerySection images={IMAGES} layout="grid" />,
    );
    // Click the first clickable image wrapper
    const clickable = container.querySelector(".cursor-pointer");
    fireEvent.click(clickable!);
    expect(getByLabelText("Close lightbox")).toBeTruthy();
  });

  it("shows the correct counter after opening the first image", () => {
    const { container, getByText } = render(
      <EnhancedGallerySection images={IMAGES} layout="grid" />,
    );
    const items = container.querySelectorAll(".cursor-pointer");
    fireEvent.click(items[0]!);
    expect(getByText("1 of 3")).toBeTruthy();
  });

  it("navigates to the next image via the Next button", () => {
    const { container, getByLabelText, getByText } = render(
      <EnhancedGallerySection images={IMAGES} layout="grid" />,
    );
    fireEvent.click(container.querySelectorAll(".cursor-pointer")[0]!);
    fireEvent.click(getByLabelText("Next image"));
    expect(getByText("2 of 3")).toBeTruthy();
  });

  it("navigates to the previous image via the Previous button", () => {
    const { container, getByLabelText, getByText } = render(
      <EnhancedGallerySection images={IMAGES} layout="grid" />,
    );
    fireEvent.click(container.querySelectorAll(".cursor-pointer")[1]!); // open at 2
    fireEvent.click(getByLabelText("Previous image"));
    expect(getByText("1 of 3")).toBeTruthy();
  });

  it("closes the lightbox when the Close button is clicked", () => {
    const { container, getByLabelText, queryByLabelText } = render(
      <EnhancedGallerySection images={IMAGES} layout="grid" />,
    );
    fireEvent.click(container.querySelectorAll(".cursor-pointer")[0]!);
    fireEvent.click(getByLabelText("Close lightbox"));
    expect(queryByLabelText("Close lightbox")).toBeNull();
  });

  it("shows the caption in the lightbox when the image has one", () => {
    const { container, getByText } = render(
      <EnhancedGallerySection images={IMAGES} layout="grid" />,
    );
    fireEvent.click(container.querySelectorAll(".cursor-pointer")[0]!);
    // Caption of first image
    expect(getByText("First photo")).toBeTruthy();
  });

  it("hides next/previous buttons in the lightbox when there is only one image", () => {
    const { container, queryByLabelText } = render(
      <EnhancedGallerySection images={[IMAGES[0]!]} layout="grid" />,
    );
    fireEvent.click(container.querySelector(".cursor-pointer")!);
    expect(queryByLabelText("Next image")).toBeNull();
    expect(queryByLabelText("Previous image")).toBeNull();
  });
});

describe("EnhancedGallerySection — string image urls", () => {
  it("accepts plain string URLs as image items", () => {
    const { getAllByRole } = render(
      <EnhancedGallerySection
        images={["https://a.com/1.jpg", "https://a.com/2.jpg"]}
        layout="grid"
      />,
    );
    expect(getAllByRole("img")).toHaveLength(2);
  });
});

describe("EnhancedGallerySection — missing-variant fallback", () => {
  // media-CDN URLs so the onError recovery (handleImgVariantError) can build
  // the Cloudflare runtime transform of the original.
  const CDN_IMAGES = [
    { url: "https://media.socialdancecentral.com/pages/abc/DSC05060.jpg", altText: "Photo" },
  ];

  it("offers AVIF + WebP <source>s pointing at precomputed variants", () => {
    const { container } = render(
      <EnhancedGallerySection images={CDN_IMAGES} layout="grid" />,
    );
    const picture = container.querySelector("picture");
    const avif = picture?.querySelector('source[type="image/avif"]');
    const webp = picture?.querySelector('source[type="image/webp"]');
    expect(avif?.getAttribute("srcset")).toContain(".v2.avif");
    expect(webp?.getAttribute("srcset")).toContain(".v2.webp");
    // The precomputed variant srcSets are the free R2 path, not Cloudflare.
    expect(avif?.getAttribute("srcset")).not.toContain("/cdn-cgi/image/");
  });

  it("recovers a 404'd variant via the Cloudflare transform, removing the shadowing <source>s", () => {
    const { container, getAllByRole } = render(
      <EnhancedGallerySection images={CDN_IMAGES} layout="grid" />,
    );
    const img = getAllByRole("img")[0] as HTMLImageElement;
    const picture = img.closest("picture") as HTMLPictureElement;

    // Happy path: src points at the precomputed R2 variant (free), not Cloudflare.
    expect(img.getAttribute("src")).toContain("__w");
    expect(img.getAttribute("src")).not.toContain("/cdn-cgi/image/");
    expect(picture.querySelectorAll("source").length).toBeGreaterThan(0);

    // Simulate the variant 404'ing.
    fireEvent.error(img);

    // Recovery swaps to the Cloudflare runtime transform, clears srcset, and
    // neutralizes the <source>s in place (media="not all", no srcset) so they stop
    // shadowing the <img> src → alt text, while staying in the tree for React to
    // unmount cleanly (no removeChild NotFoundError, Sentry WWW-B).
    expect(img.dataset.variantFallback).toBe("cf");
    expect(img.getAttribute("src")).toContain("/cdn-cgi/image/");
    expect(img.getAttribute("srcset") ?? "").toBe("");
    for (const source of picture.querySelectorAll("source")) {
      expect(source.getAttribute("media")).toBe("not all");
      expect(source.getAttribute("srcset")).toBeNull();
    }
    expect(container).toBeTruthy();
  });

  it("falls back to the raw original on a second error, then stops (no loop)", () => {
    const { getAllByRole } = render(
      <EnhancedGallerySection images={CDN_IMAGES} layout="grid" />,
    );
    const img = getAllByRole("img")[0] as HTMLImageElement;
    fireEvent.error(img); // → CF transform
    fireEvent.error(img); // → raw original
    expect(img.dataset.variantFallback).toBe("original");
    expect(img.getAttribute("src")).toBe(CDN_IMAGES[0]?.url);
    const afterOriginal = img.getAttribute("src");
    fireEvent.error(img); // → no-op
    expect(img.getAttribute("src")).toBe(afterOriginal);
  });
});
