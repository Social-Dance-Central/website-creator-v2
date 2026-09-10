/**
 * Additional EnhancedGallerySection tests — covers uncovered branches:
 * keyboard navigation, border/glow styles, imageFit=contain, overlayText,
 * hoverEffect variants, gap/roundness options, cardColumns context.
 */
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
