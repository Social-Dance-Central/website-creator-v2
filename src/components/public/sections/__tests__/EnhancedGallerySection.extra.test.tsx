/**
 * Additional EnhancedGallerySection tests — covers uncovered branches:
 * keyboard navigation, border/glow styles, imageFit=contain, overlayText,
 * hoverEffect variants, gap/roundness options, cardColumns context.
 */
import { describe, it, expect, beforeAll, afterEach, vi } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import EnhancedGallerySection from "../EnhancedGallerySection";
import { distributeMasonryColumns } from "@/lib/public/gallery";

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
  { url: "https://example.com/photo1.jpg", altText: "Photo 1", caption: "Caption 1" },
  { url: "https://example.com/photo2.jpg", altText: "Photo 2" },
  { url: "https://example.com/photo3.jpg", altText: "Photo 3" },
];

// ---------------------------------------------------------------------------
// Tests — keyboard navigation in the lightbox
// ---------------------------------------------------------------------------
describe("EnhancedGallerySection — keyboard navigation", () => {
  it("advances to the next image when ArrowRight is pressed in the lightbox", () => {
    const { container, getByText } = render(
      <EnhancedGallerySection images={IMAGES} layout="grid" />,
    );
    // Open lightbox at index 0
    fireEvent.click(container.querySelectorAll(".cursor-pointer")[0]!);
    expect(getByText("1 of 3")).toBeTruthy();
    // Press ArrowRight
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(getByText("2 of 3")).toBeTruthy();
  });

  it("goes to the previous image when ArrowLeft is pressed in the lightbox", () => {
    const { container, getByText } = render(
      <EnhancedGallerySection images={IMAGES} layout="grid" />,
    );
    // Open at index 1
    fireEvent.click(container.querySelectorAll(".cursor-pointer")[1]!);
    expect(getByText("2 of 3")).toBeTruthy();
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(getByText("1 of 3")).toBeTruthy();
  });

  it("closes the lightbox when Escape is pressed", () => {
    const { container, queryByLabelText } = render(
      <EnhancedGallerySection images={IMAGES} layout="grid" />,
    );
    fireEvent.click(container.querySelectorAll(".cursor-pointer")[0]!);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(queryByLabelText("Close lightbox")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Tests — border and glow styles
// ---------------------------------------------------------------------------
describe("EnhancedGallerySection — border enabled", () => {
  it("renders without error when borderEnabled is true", () => {
    const { getAllByRole } = render(
      <EnhancedGallerySection
        images={IMAGES}
        layout="grid"
        borderEnabled={true}
        borderColor="#ff0000"
      />,
    );
    expect(getAllByRole("img")).toHaveLength(3);
  });
});

describe("EnhancedGallerySection — glow enabled", () => {
  it("renders without error when glowEnabled is true", () => {
    const { getAllByRole } = render(
      <EnhancedGallerySection
        images={IMAGES}
        layout="grid"
        glowEnabled={true}
        glowColor="#00ff00"
      />,
    );
    expect(getAllByRole("img")).toHaveLength(3);
  });
});

// ---------------------------------------------------------------------------
// Tests — imageFit=contain
// ---------------------------------------------------------------------------
describe("EnhancedGallerySection — imageFit=contain", () => {
  it("renders images without the aspect-square class when imageFit is contain", () => {
    const { container } = render(
      <EnhancedGallerySection images={IMAGES} layout="grid" imageFit="contain" />,
    );
    const items = container.querySelectorAll(".cursor-pointer");
    items.forEach((item) => {
      expect(item.className).not.toContain("aspect-square");
    });
  });
});

// ---------------------------------------------------------------------------
// Tests — hoverEffect variants
// ---------------------------------------------------------------------------
describe("EnhancedGallerySection — hoverEffect variants", () => {
  it("renders without error with hoverEffect=lift", () => {
    const { getAllByRole } = render(
      <EnhancedGallerySection images={IMAGES} layout="grid" hoverEffect="lift" />,
    );
    expect(getAllByRole("img")).toHaveLength(3);
  });

  it("renders the owner's overlay label with hoverEffect=overlay in strip layout", () => {
    const { getAllByRole, getAllByText } = render(
      <EnhancedGallerySection images={IMAGES} layout="strip" hoverEffect="overlay" overlayText="Ver la foto" />,
    );
    expect(getAllByRole("img")).toHaveLength(3);
    // The authored (already language-resolved) label is rendered verbatim — the
    // hardcoded English "View Photo" is gone.
    expect(getAllByText("Ver la foto")).toHaveLength(3);
  });

  it("renders without error with hoverEffect=glow in strip layout", () => {
    const { getAllByRole } = render(
      <EnhancedGallerySection
        images={IMAGES}
        layout="strip"
        hoverEffect="glow"
        glowColor="#3b82f6"
      />,
    );
    expect(getAllByRole("img")).toHaveLength(3);
  });
});

// ---------------------------------------------------------------------------
// Tests — gap options
// ---------------------------------------------------------------------------
describe("EnhancedGallerySection — gap options", () => {
  it("renders correctly with gap=tight", () => {
    const { getAllByRole } = render(
      <EnhancedGallerySection images={IMAGES} layout="grid" gap="tight" />,
    );
    expect(getAllByRole("img")).toHaveLength(3);
  });

  it("renders correctly with gap=wide", () => {
    const { getAllByRole } = render(
      <EnhancedGallerySection images={IMAGES} layout="grid" gap="wide" />,
    );
    expect(getAllByRole("img")).toHaveLength(3);
  });
});

// ---------------------------------------------------------------------------
// Tests — roundness options
// ---------------------------------------------------------------------------
describe("EnhancedGallerySection — roundness options", () => {
  it("renders correctly with roundness=none", () => {
    const { getAllByRole } = render(
      <EnhancedGallerySection images={IMAGES} layout="grid" roundness="none" />,
    );
    expect(getAllByRole("img")).toHaveLength(3);
  });

  it("renders correctly with roundness=full", () => {
    const { getAllByRole } = render(
      <EnhancedGallerySection images={IMAGES} layout="grid" roundness="full" />,
    );
    expect(getAllByRole("img")).toHaveLength(3);
  });
});

// ---------------------------------------------------------------------------
// Tests — cardColumns (card-grid context)
// ---------------------------------------------------------------------------
describe("EnhancedGallerySection — cardColumns context", () => {
  it("renders all images when cardColumns is set to 2", () => {
    const { getAllByRole } = render(
      <EnhancedGallerySection images={IMAGES} layout="grid" cardColumns={2} />,
    );
    expect(getAllByRole("img")).toHaveLength(3);
  });

  it("renders all images when cardColumns is set to 4 (card-quarter context)", () => {
    const { getAllByRole } = render(
      <EnhancedGallerySection images={IMAGES} layout="grid" cardColumns={4} />,
    );
    expect(getAllByRole("img")).toHaveLength(3);
  });
});

// ---------------------------------------------------------------------------
// Tests — captions in strip layout
// ---------------------------------------------------------------------------
describe("EnhancedGallerySection — captions in strip", () => {
  it("does not show captions in the strip when showCaptions is false", () => {
    const { queryByText } = render(
      <EnhancedGallerySection images={IMAGES} layout="strip" showCaptions={false} />,
    );
    expect(queryByText("Caption 1")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Tests — masonry with multiple columns
// ---------------------------------------------------------------------------
describe("EnhancedGallerySection — masonry columns", () => {
  it("renders all images in masonry layout with 3 columns", () => {
    const { getAllByRole } = render(
      <EnhancedGallerySection images={IMAGES} layout="masonry" columns={3} />,
    );
    expect(getAllByRole("img")).toHaveLength(3);
  });

  /** Fake a viewport `widthPx` wide for the min-width queries the masonry hook reads. */
  const stubViewportWidth = (widthPx: number) => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: widthPx >= Number(/min-width:\s*(\d+)px/.exec(query)?.[1] ?? Infinity),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
  };
  afterEach(() => { vi.unstubAllGlobals(); });

  // Regression: 3 column divs in the 2-track sm grid wrapped the 3rd column under
  // the 1st, leaving an empty band on the right at the end of the gallery.
  it("renders only as many column divs as the viewport's grid tracks", () => {
    stubViewportWidth(700); // sm → 2 tracks
    const { container } = render(
      <EnhancedGallerySection images={IMAGES} layout="masonry" columns={3} />,
    );
    const outer = container.firstElementChild as HTMLElement;
    expect(outer.children).toHaveLength(2);
    expect(container.querySelectorAll("img")).toHaveLength(3);
  });

  it("caps column divs at the configured columns on wide viewports", () => {
    stubViewportWidth(1400); // xl → up to 5 tracks
    const { container } = render(
      <EnhancedGallerySection images={IMAGES} layout="masonry" columns={3} />,
    );
    expect((container.firstElementChild as HTMLElement).children).toHaveLength(3);
  });

  it.each(["strip", "masonry", "grid", "justified"])("keeps the alt texts out of sight in the %s layout: no hover tooltip", (layout) => {
    const { container, getAllByAltText } = render(<EnhancedGallerySection images={IMAGES} layout={layout} columns={3} />);
    const [photo] = getAllByAltText(/^Photo /);
    expect(photo?.hasAttribute("title")).toBe(false);
    expect(container.querySelector("img[title]")).toBeNull();
  });

  it("opens the lightbox at the true index from a balanced column", () => {
    stubViewportWidth(700);
    const { getByAltText, getByText } = render(
      <EnhancedGallerySection images={IMAGES} layout="masonry" columns={3} />,
    );
    fireEvent.click(getByAltText("Photo 3").closest(".cursor-pointer")!);
    expect(getByText("3 of 3")).toBeTruthy();
  });
});

describe("distributeMasonryColumns", () => {
  const img = (width?: number, height?: number) => ({ url: "u", width, height });

  it("round-robins equal-height (cover) items", () => {
    expect(distributeMasonryColumns([img(), img(), img(), img(), img()], 2, true)).toEqual([
      [0, 2, 4],
      [1, 3],
    ]);
  });

  it("places each item in the shortest column by aspect ratio", () => {
    // 0: tall poster (2.0) → col 0; 1: landscape (0.5) → col 1; 2 → col 1 (0.5 < 2);
    // 3 → col 1 (1.0 < 2); 4 → col 1 ties at 2.0 → leftmost (col 0).
    const images = [img(100, 200), img(200, 100), img(200, 100), img(200, 200), img(100, 100)];
    expect(distributeMasonryColumns(images, 2, false)).toEqual([
      [0, 4],
      [1, 2, 3],
    ]);
  });

  it("treats unknown dimensions as square and ignores ratios in cover mode", () => {
    expect(distributeMasonryColumns([img(100, 300), img(), img()], 2, true)).toEqual([[0, 2], [1]]);
    expect(distributeMasonryColumns([img(100, 300), img(), img()], 2, false)).toEqual([[0], [1, 2]]);
  });

  it("is prefix-stable so the progressive window never reshuffles placed items", () => {
    const images = [img(100, 250), img(300, 100), img(100, 100), img(100, 180), img(200, 90), img()];
    const full = distributeMasonryColumns(images, 3, false);
    const prefix = distributeMasonryColumns(images.slice(0, 4), 3, false);
    prefix.forEach((col, c) => { expect(full[c]?.slice(0, col.length)).toEqual(col); });
  });
});

// ---------------------------------------------------------------------------
// Tests — lightbox wraps around
// ---------------------------------------------------------------------------
describe("EnhancedGallerySection — lightbox wrap-around", () => {
  it("wraps from the last image to the first on Next", () => {
    const { container, getByLabelText, getByText } = render(
      <EnhancedGallerySection images={IMAGES} layout="grid" />,
    );
    // Open at last image (index 2)
    const items = container.querySelectorAll(".cursor-pointer");
    fireEvent.click(items[items.length - 1]!);
    expect(getByText("3 of 3")).toBeTruthy();
    fireEvent.click(getByLabelText("Next image"));
    expect(getByText("1 of 3")).toBeTruthy();
  });

  it("wraps from the first image to the last on Previous", () => {
    const { container, getByLabelText, getByText } = render(
      <EnhancedGallerySection images={IMAGES} layout="grid" />,
    );
    fireEvent.click(container.querySelectorAll(".cursor-pointer")[0]!);
    expect(getByText("1 of 3")).toBeTruthy();
    fireEvent.click(getByLabelText("Previous image"));
    expect(getByText("3 of 3")).toBeTruthy();
  });
});
