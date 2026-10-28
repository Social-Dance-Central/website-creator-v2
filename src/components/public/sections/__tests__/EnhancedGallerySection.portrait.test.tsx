/**
 * EnhancedGallerySection — captions on vertical layouts, the "portrait" card fit
 * (artist line-ups: optional name, hover/tap video) and the lightbox description.
 */
import { describe, it, expect } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import EnhancedGallerySection from "../EnhancedGallerySection";

const ARTISTS = [
  { url: "https://example.com/aaron.webp", altText: "Aaron", caption: "Aaron", videoUrl: "https://example.com/aaron.mp4", description: "Line one\nLine two" },
  { url: "https://example.com/anita.webp", altText: "Anita", caption: "" },
];

describe("EnhancedGallerySection — captions on grid/masonry/justified", () => {
  it.each(["grid", "masonry", "justified"])("renders captions in %s when showCaptions is on", (layout) => {
    const { getByText } = render(
      <EnhancedGallerySection images={ARTISTS} layout={layout} imageFit="contain" showCaptions />,
    );
    expect(getByText("Aaron")).toBeTruthy();
  });

  it("hides captions in grid when showCaptions is off", () => {
    const { queryByText } = render(<EnhancedGallerySection images={ARTISTS} layout="grid" />);
    expect(queryByText("Aaron")).toBeNull();
  });
});

describe("EnhancedGallerySection — imageFit=portrait", () => {
  it("renders a 3:4 card with the name plate only for images that have a name", () => {
    const { container } = render(
      <EnhancedGallerySection images={ARTISTS} layout="grid" imageFit="portrait" showCaptions />,
    );
    expect(container.querySelectorAll(".aspect-\\[3\\/4\\]")).toHaveLength(2);
    const plates = container.querySelectorAll("figcaption");
    expect(plates).toHaveLength(1);
    expect(plates[0]?.textContent).toBe("Aaron");
  });

  it("shows a play badge and mounts the video only while a mouse hovers", () => {
    const { container } = render(
      <EnhancedGallerySection images={ARTISTS} layout="grid" imageFit="portrait" />,
    );
    const card = container.querySelector("figure");
    if (!card) throw new Error("no card");
    expect(container.querySelector("video")).toBeNull();
    expect(card.querySelector("svg")).toBeTruthy();

    fireEvent.pointerEnter(card, { pointerType: "mouse" });
    expect(container.querySelector("video")?.getAttribute("src")).toBe("https://example.com/aaron.mp4");

    fireEvent.pointerLeave(card, { pointerType: "mouse" });
    expect(container.querySelector("video")).toBeNull();
  });

  it("on touch, the first tap plays the video and the second opens the lightbox", () => {
    const { container, queryByLabelText } = render(
      <EnhancedGallerySection images={ARTISTS} layout="grid" imageFit="portrait" />,
    );
    const card = container.querySelector("figure");
    if (!card) throw new Error("no card");

    fireEvent.pointerDown(card, { pointerType: "touch" });
    fireEvent.click(card);
    expect(container.querySelector("video")).toBeTruthy();
    expect(queryByLabelText("Close lightbox")).toBeNull();

    fireEvent.pointerDown(card, { pointerType: "touch" });
    fireEvent.click(card);
    expect(queryByLabelText("Close lightbox")).toBeTruthy();
  });

  it("opens the lightbox on the first tap when the card has no video", () => {
    const { container, queryByLabelText } = render(
      <EnhancedGallerySection images={ARTISTS} layout="grid" imageFit="portrait" />,
    );
    const card = container.querySelectorAll("figure")[1];
    if (!card) throw new Error("no card");
    fireEvent.pointerDown(card, { pointerType: "touch" });
    fireEvent.click(card);
    expect(queryByLabelText("Close lightbox")).toBeTruthy();
  });

  it("does not put an uneven ratio into masonry distribution (uniform cards)", () => {
    const { container } = render(
      <EnhancedGallerySection images={ARTISTS} layout="masonry" imageFit="portrait" />,
    );
    expect(container.querySelectorAll("figure")).toHaveLength(2);
  });
});

describe("EnhancedGallerySection — lightbox description", () => {
  it("shows the name and the description in the lightbox", () => {
    const { container, getByText } = render(
      <EnhancedGallerySection images={ARTISTS} layout="grid" imageFit="contain" />,
    );
    const first = container.querySelector(".cursor-pointer");
    if (!first) throw new Error("no tile");
    fireEvent.click(first);
    expect(getByText("Aaron")).toBeTruthy();
    expect(getByText(/Line one/).className).toContain("whitespace-pre-line");
  });
});
