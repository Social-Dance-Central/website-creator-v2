/**
 * EnhancedGallerySection branch coverage tests.
 * Targets: layout variants (strip/masonry/grid/justified), lightbox open/close,
 * keyboard navigation, hover effects, border/glow styles, caption rendering,
 * cardColumns grid adjustment, imageFit=contain, gap/roundness variants.
 *
 * createPortal renders into document.body in jsdom — lightbox content is accessible.
 */
import { describe, it, expect, vi, beforeAll, afterEach } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import EnhancedGallerySection from "../EnhancedGallerySection";

beforeAll(() => {
  // scrollBy is not implemented in jsdom
  Element.prototype.scrollBy = vi.fn();
});

afterEach(() => {
  vi.restoreAllMocks();
});

const IMAGES = [
  { url: "https://example.com/img1.jpg", altText: "Image 1", caption: "Cap 1" },
  { url: "https://example.com/img2.jpg", altText: "Image 2", caption: "Cap 2" },
  { url: "https://example.com/img3.jpg", altText: "Image 3" },
];

// ---------------------------------------------------------------------------
// Empty state
// ---------------------------------------------------------------------------
describe("EnhancedGallerySection — empty state", () => {
  it("renders the empty state when no images are provided", () => {
    const { getByText } = render(<EnhancedGallerySection images={[]} />);
    expect(getByText("No images added yet")).toBeTruthy();
  });

  it("renders the empty state when images prop is undefined", () => {
    const { getByText } = render(<EnhancedGallerySection />);
    expect(getByText("No images added yet")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// Layout variants
// ---------------------------------------------------------------------------
describe("EnhancedGallerySection — layout=strip (default)", () => {
  it("renders the strip scroll container", () => {
    const { container } = render(
      <EnhancedGallerySection images={IMAGES} layout="strip" />,
    );
    expect(container.querySelector(".enhanced-gallery-strip")).not.toBeNull();
  });

  it("renders scroll left/right buttons in the strip", () => {
    const { getAllByRole } = render(
      <EnhancedGallerySection images={IMAGES} layout="strip" />,
    );
    expect(getAllByRole("button", { name: "Scroll left" }).length).toBeGreaterThan(0);
    expect(getAllByRole("button", { name: "Scroll right" }).length).toBeGreaterThan(0);
  });

  it("calls scrollBy when strip scroll buttons are clicked", () => {
    const scrollBySpy = vi.fn();
    Element.prototype.scrollBy = scrollBySpy;

    const { getByRole } = render(
      <EnhancedGallerySection images={IMAGES} layout="strip" />,
    );
    fireEvent.click(getByRole("button", { name: "Scroll right" }));
    expect(scrollBySpy).toHaveBeenCalled();
    fireEvent.click(getByRole("button", { name: "Scroll left" }));
    expect(scrollBySpy).toHaveBeenCalledTimes(2);
  });
});

describe("EnhancedGallerySection — layout=masonry", () => {
  it("renders a grid container for masonry layout", () => {
    const { container } = render(
      <EnhancedGallerySection images={IMAGES} layout="masonry" columns={3} />,
    );
    // Masonry renders a top-level grid div
    const grid = container.querySelector(".grid");
    expect(grid).not.toBeNull();
  });

  it("renders all images in masonry layout", () => {
    const { getAllByRole } = render(
      <EnhancedGallerySection images={IMAGES} layout="masonry" columns={3} />,
    );
    const imgs = getAllByRole("img");
    expect(imgs.length).toBe(IMAGES.length);
  });
});

describe("EnhancedGallerySection — layout=grid", () => {
  it("renders a grid container for grid layout", () => {
    const { container } = render(
      <EnhancedGallerySection images={IMAGES} layout="grid" columns={3} />,
    );
    expect(container.querySelector(".grid")).not.toBeNull();
  });

  it("renders all images in grid layout", () => {
    const { getAllByRole } = render(
      <EnhancedGallerySection images={IMAGES} layout="grid" />,
    );
    expect(getAllByRole("img").length).toBe(IMAGES.length);
  });

  it("adjusts to single column at lg breakpoint when cardColumns >= 4", () => {
    const { container } = render(
      <EnhancedGallerySection
        images={IMAGES}
        layout="grid"
        columns={3}
        cardColumns={4}
      />,
    );
    const grid = container.querySelector(".grid");
    expect(grid?.className).toContain("lg:grid-cols-1");
  });

  it("limits effectiveCols to 2 when in card-grid (cardColumns set)", () => {
    const { container } = render(
      <EnhancedGallerySection
        images={IMAGES}
        layout="grid"
        columns={5}
        cardColumns={2}
      />,
    );
    const grid = container.querySelector(".grid");
    // With cardColumns set and effectiveCols capped at 2, renders grid-cols-2
    expect(grid?.className).toContain("grid-cols-2");
  });
});

describe("EnhancedGallerySection — layout=justified", () => {
  it("renders a flex-wrap container for justified layout", () => {
    const { container } = render(
      <EnhancedGallerySection images={IMAGES} layout="justified" />,
    );
    const wrapper = container.querySelector(".flex.flex-wrap");
    expect(wrapper).not.toBeNull();
  });

  it("renders all images in justified layout", () => {
    const { getAllByRole } = render(
      <EnhancedGallerySection images={IMAGES} layout="justified" />,
    );
    expect(getAllByRole("img").length).toBe(IMAGES.length);
  });
});

// ---------------------------------------------------------------------------
// Lightbox
// ---------------------------------------------------------------------------
describe("EnhancedGallerySection — lightbox", () => {
  it("opens the lightbox when an image is clicked", () => {
    const { getAllByRole } = render(
      <EnhancedGallerySection images={IMAGES} layout="grid" />,
    );
    const imgs = getAllByRole("img");
    fireEvent.click(imgs[0]!.closest("div")!);
    // Lightbox is portaled to document.body
    expect(document.querySelector("[aria-label='Close lightbox']")).not.toBeNull();
  });

  it("closes the lightbox when the close button is clicked", () => {
    const { getAllByRole } = render(
      <EnhancedGallerySection images={IMAGES} layout="grid" />,
    );
    fireEvent.click(getAllByRole("img")[0]!.closest("div")!);
    const closeBtn = document.querySelector("[aria-label='Close lightbox']");
    expect(closeBtn).not.toBeNull();
    fireEvent.click(closeBtn!);
    expect(document.querySelector("[aria-label='Close lightbox']")).toBeNull();
  });

  it("closes the lightbox when the backdrop is clicked", () => {
    const { getAllByRole } = render(
      <EnhancedGallerySection images={IMAGES} layout="grid" />,
    );
    fireEvent.click(getAllByRole("img")[0]!.closest("div")!);
    // The backdrop is the fixed inset-0 div
    const backdrop = document.querySelector(".fixed.inset-0");
    expect(backdrop).not.toBeNull();
    fireEvent.click(backdrop!);
    expect(document.querySelector(".fixed.inset-0")).toBeNull();
  });

  it("navigates to the next image via the next button", () => {
    render(<EnhancedGallerySection images={IMAGES} layout="grid" />);
    const thumbs = document.querySelectorAll(".grid img");
    fireEvent.click(thumbs[0]!.closest("div")!);

    const nextBtn = document.querySelector("[aria-label='Next image']");
    expect(nextBtn).not.toBeNull();
    fireEvent.click(nextBtn!);

    // Counter should now show "2 of 3"
    expect(document.body.textContent).toContain("2 of 3");
  });

  it("navigates to the previous image via the previous button", () => {
    render(<EnhancedGallerySection images={IMAGES} layout="grid" />);
    const thumbs = document.querySelectorAll(".grid img");
    // Open on the second image
    fireEvent.click(thumbs[1]!.closest("div")!);

    const prevBtn = document.querySelector("[aria-label='Previous image']");
    fireEvent.click(prevBtn!);

    expect(document.body.textContent).toContain("1 of 3");
  });

  it("shows image counter in lightbox", () => {
    render(<EnhancedGallerySection images={IMAGES} layout="grid" />);
    fireEvent.click(document.querySelectorAll(".grid div.cursor-pointer")[0]!);
    expect(document.body.textContent).toContain("1 of 3");
  });

  it("wraps around from last to first image via next button", () => {
    render(<EnhancedGallerySection images={IMAGES} layout="grid" />);
    // Open on the last image
    const thumbDivs = document.querySelectorAll(".grid div.cursor-pointer");
    fireEvent.click(thumbDivs[thumbDivs.length - 1]!);

    const nextBtn = document.querySelector("[aria-label='Next image']");
    fireEvent.click(nextBtn!);

    expect(document.body.textContent).toContain("1 of 3");
  });

  it("closes lightbox on Escape key press", () => {
    render(<EnhancedGallerySection images={IMAGES} layout="grid" />);
    const thumbDivs = document.querySelectorAll(".grid div.cursor-pointer");
    fireEvent.click(thumbDivs[0]!);
    expect(document.querySelector("[aria-label='Close lightbox']")).not.toBeNull();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(document.querySelector("[aria-label='Close lightbox']")).toBeNull();
  });

  it("navigates with ArrowRight key", () => {
    render(<EnhancedGallerySection images={IMAGES} layout="grid" />);
    fireEvent.click(document.querySelectorAll(".grid div.cursor-pointer")[0]!);

    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(document.body.textContent).toContain("2 of 3");
  });

  it("navigates with ArrowLeft key", () => {
    render(<EnhancedGallerySection images={IMAGES} layout="grid" />);
    fireEvent.click(document.querySelectorAll(".grid div.cursor-pointer")[1]!);

    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(document.body.textContent).toContain("1 of 3");
  });

  it("renders caption in lightbox when image has caption", () => {
    render(<EnhancedGallerySection images={IMAGES} layout="grid" />);
    fireEvent.click(document.querySelectorAll(".grid div.cursor-pointer")[0]!);
    // Image 1 has caption "Cap 1"
    expect(document.body.textContent).toContain("Cap 1");
  });

  it("does not render previous/next buttons when only one image is present", () => {
    render(
      <EnhancedGallerySection
        images={[IMAGES[0]!]}
        layout="grid"
      />,
    );
    fireEvent.click(document.querySelectorAll(".grid div.cursor-pointer")[0]!);
    expect(document.querySelector("[aria-label='Previous image']")).toBeNull();
    expect(document.querySelector("[aria-label='Next image']")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Caption in strip thumbnails
// ---------------------------------------------------------------------------
describe("EnhancedGallerySection — strip captions", () => {
  it("renders captions on strip images when showCaptions=true", () => {
    const { container } = render(
      <EnhancedGallerySection images={IMAGES} layout="strip" showCaptions={true} />,
    );
    // Caption text "Cap 1" should appear in the strip figure
    expect(container.textContent).toContain("Cap 1");
  });

  it("does not render captions when showCaptions=false (default)", () => {
    const { container } = render(
      <EnhancedGallerySection images={IMAGES} layout="strip" showCaptions={false} />,
    );
    expect(container.textContent).not.toContain("Cap 1");
  });
});

// ---------------------------------------------------------------------------
// Border and glow styles
// ---------------------------------------------------------------------------
describe("EnhancedGallerySection — border and glow", () => {
  it("applies border styles when borderEnabled=true", () => {
    const { container } = render(
      <EnhancedGallerySection
        images={IMAGES}
        layout="grid"
        borderEnabled={true}
        borderColor="#ff0000"
      />,
    );
    const img = container.querySelector("div.cursor-pointer") as HTMLElement;
    expect(img?.style.borderWidth).toBe("2px");
    expect(img?.style.borderStyle).toBe("solid");
    // jsdom normalizes hex to rgb when reading back style.borderColor
    expect(img?.style.borderColor).toBe("rgb(255, 0, 0)");
  });

  it("applies glow styles when glowEnabled=true", () => {
    const { container } = render(
      <EnhancedGallerySection
        images={IMAGES}
        layout="grid"
        glowEnabled={true}
        glowColor="#00ff00"
      />,
    );
    const img = container.querySelector("div.cursor-pointer") as HTMLElement;
    expect(img?.style.boxShadow).toContain("#00ff00");
  });

  it("applies no box-shadow when glowEnabled=false", () => {
    const { container } = render(
      <EnhancedGallerySection
        images={IMAGES}
        layout="grid"
        glowEnabled={false}
      />,
    );
    const img = container.querySelector("div.cursor-pointer") as HTMLElement;
    expect(img?.style.boxShadow).toBe("");
  });
});

// ---------------------------------------------------------------------------
// imageFit=contain
// ---------------------------------------------------------------------------
describe("EnhancedGallerySection — imageFit=contain", () => {
  it("does not apply aspect-square when imageFit is contain", () => {
    const { container } = render(
      <EnhancedGallerySection
        images={IMAGES}
        layout="grid"
        imageFit="contain"
      />,
    );
    const imgWrapper = container.querySelector("div.cursor-pointer");
    expect(imgWrapper?.className).not.toContain("aspect-square");
  });
});

// ---------------------------------------------------------------------------
// Gap variants
// ---------------------------------------------------------------------------
describe("EnhancedGallerySection — gap variants", () => {
  it("uses gap-1 for tight gap in grid layout", () => {
    const { container } = render(
      <EnhancedGallerySection images={IMAGES} layout="grid" gap="tight" />,
    );
    const grid = container.querySelector(".grid");
    expect(grid?.className).toContain("gap-1");
  });

  it("uses wide gap classes for wide gap in grid layout", () => {
    const { container } = render(
      <EnhancedGallerySection images={IMAGES} layout="grid" gap="wide" />,
    );
    const grid = container.querySelector(".grid");
    expect(grid?.className).toContain("gap-4");
  });

  it("falls back to normal gap for unknown gap value", () => {
    const { container } = render(
      <EnhancedGallerySection images={IMAGES} layout="grid" gap="unknown" />,
    );
    const grid = container.querySelector(".grid");
    expect(grid?.className).toContain("gap-2");
  });
});

// ---------------------------------------------------------------------------
// Roundness variants
// ---------------------------------------------------------------------------
describe("EnhancedGallerySection — roundness", () => {
  it("applies rounded-none for roundness=none", () => {
    const { container } = render(
      <EnhancedGallerySection images={IMAGES} layout="grid" roundness="none" />,
    );
    const imgWrapper = container.querySelector("div.cursor-pointer");
    expect(imgWrapper?.className).toContain("rounded-none");
  });

  it("applies rounded-xl for roundness=full", () => {
    const { container } = render(
      <EnhancedGallerySection images={IMAGES} layout="grid" roundness="full" />,
    );
    const imgWrapper = container.querySelector("div.cursor-pointer");
    expect(imgWrapper?.className).toContain("rounded-xl");
  });
});

// ---------------------------------------------------------------------------
// String image normalisation
// ---------------------------------------------------------------------------
describe("EnhancedGallerySection — string image input", () => {
  it("accepts plain URL strings as image entries", () => {
    const { getAllByRole } = render(
      <EnhancedGallerySection
        images={["https://example.com/a.jpg", "https://example.com/b.jpg"]}
        layout="grid"
      />,
    );
    expect(getAllByRole("img").length).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// Hover effects in strip
// ---------------------------------------------------------------------------
describe("EnhancedGallerySection — hover effects in strip", () => {
  it("renders overlay div for hoverEffect=overlay in strip", () => {
    const { container } = render(
      <EnhancedGallerySection
        images={IMAGES}
        layout="strip"
        hoverEffect="overlay"
        overlayText="View gallery"
      />,
    );
    // The overlay div with bg-black/0 class should be present in each strip figure
    expect(container.querySelector(".bg-black\\/0")).not.toBeNull();
  });

  it("renders the hover scrim but no label when no overlay text is authored", () => {
    const { container, queryByText } = render(
      <EnhancedGallerySection images={IMAGES} layout="strip" hoverEffect="overlay" />,
    );
    expect(container.querySelector(".bg-black\\/0")).not.toBeNull();
    expect(queryByText("View Photo")).toBeNull();
  });

  it("renders glow div for hoverEffect=glow in strip", () => {
    const { container } = render(
      <EnhancedGallerySection
        images={IMAGES}
        layout="strip"
        hoverEffect="glow"
        glowColor="#ff00ff"
      />,
    );
    // The glow overlay div has pointer-events-none
    expect(container.querySelector(".pointer-events-none")).not.toBeNull();
  });
});
