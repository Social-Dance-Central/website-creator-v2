import { describe, it, expect, beforeAll } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import GallerySection from "../GallerySection";

// GallerySection uses createPortal into previewDoc.body.
// With no PreviewDocumentProvider the context falls back to global `document`.

beforeAll(() => {
  // jsdom does not implement IntersectionObserver.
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
  { url: "https://example.com/a.jpg", altText: "Image A" },
  { url: "https://example.com/b.jpg", altText: "Image B" },
  { url: "https://example.com/c.jpg", altText: "Image C" },
];

describe("GallerySection — empty state", () => {
  it("renders fallback text when no images are provided", () => {
    const { getByText } = render(<GallerySection />);
    expect(getByText("No images added yet")).toBeTruthy();
  });

  it("renders fallback text when images array is empty", () => {
    const { getByText } = render(<GallerySection images={[]} />);
    expect(getByText("No images added yet")).toBeTruthy();
  });
});

describe("GallerySection — thumbnail grid", () => {
  it("renders an img for each image", () => {
    const { getAllByRole } = render(<GallerySection images={IMAGES} />);
    const imgs = getAllByRole("img");
    expect(imgs).toHaveLength(IMAGES.length);
  });

  it("uses the altText for each img alt attribute", () => {
    const { getByAltText } = render(<GallerySection images={IMAGES} />);
    expect(getByAltText("Image A")).toBeTruthy();
    expect(getByAltText("Image B")).toBeTruthy();
  });

  it("accepts string urls as image items", () => {
    const { getAllByRole } = render(
      <GallerySection images={["https://a.com/1.jpg", "https://a.com/2.jpg"]} />,
    );
    expect(getAllByRole("img")).toHaveLength(2);
  });
});

describe("GallerySection — lightbox", () => {
  it("opens the lightbox when a thumbnail is clicked", () => {
    const { getAllByRole, getByLabelText } = render(<GallerySection images={IMAGES} />);
    const figures = getAllByRole("figure");
    fireEvent.click(figures[0]!);
    // Close button appears in the lightbox
    expect(getByLabelText("Close lightbox")).toBeTruthy();
  });

  it("shows the image counter in the lightbox", () => {
    const { getAllByRole, getByText } = render(<GallerySection images={IMAGES} />);
    fireEvent.click(getAllByRole("figure")[0]!);
    expect(getByText("1 of 3")).toBeTruthy();
  });

  it("closes the lightbox when the close button is clicked", () => {
    const { getAllByRole, getByLabelText, queryByLabelText } = render(
      <GallerySection images={IMAGES} />,
    );
    fireEvent.click(getAllByRole("figure")[0]!);
    expect(getByLabelText("Close lightbox")).toBeTruthy();
    fireEvent.click(getByLabelText("Close lightbox"));
    expect(queryByLabelText("Close lightbox")).toBeNull();
  });

  it("navigates to the next image when next button is clicked", () => {
    const { getAllByRole, getByLabelText, getByText } = render(
      <GallerySection images={IMAGES} />,
    );
    fireEvent.click(getAllByRole("figure")[0]!);
    expect(getByText("1 of 3")).toBeTruthy();
    fireEvent.click(getByLabelText("Next image"));
    expect(getByText("2 of 3")).toBeTruthy();
  });

  it("navigates to the previous image when prev button is clicked", () => {
    const { getAllByRole, getByLabelText, getByText } = render(
      <GallerySection images={IMAGES} />,
    );
    fireEvent.click(getAllByRole("figure")[1]!); // open at index 1 → "2 of 3"
    fireEvent.click(getByLabelText("Previous image"));
    expect(getByText("1 of 3")).toBeTruthy();
  });

  it("wraps around from the last image to the first when next is clicked", () => {
    const { getAllByRole, getByLabelText, getByText } = render(
      <GallerySection images={IMAGES} />,
    );
    fireEvent.click(getAllByRole("figure")[2]!); // open at index 2 → "3 of 3"
    expect(getByText("3 of 3")).toBeTruthy();
    fireEvent.click(getByLabelText("Next image"));
    expect(getByText("1 of 3")).toBeTruthy();
  });

  it("does not show navigation buttons when there is only one image", () => {
    const { getAllByRole, queryByLabelText } = render(
      <GallerySection images={[IMAGES[0]!]} />,
    );
    fireEvent.click(getAllByRole("figure")[0]!);
    expect(queryByLabelText("Next image")).toBeNull();
    expect(queryByLabelText("Previous image")).toBeNull();
  });
});
