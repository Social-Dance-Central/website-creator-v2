/**
 * GalleryLightbox on its own (both the Gallery and the Image carousel open it): stepping
 * and closing through the owner's state setter.
 */
import { useState } from "react";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { GalleryLightbox } from "../GalleryLightbox";

const IMAGES = [
  { url: "https://cdn.test/a.jpg", altText: "First" },
  { url: "https://cdn.test/b.jpg", altText: "Second" },
  { url: "https://cdn.test/c.jpg", altText: "Third" },
  { url: "https://cdn.test/d.jpg", altText: "Fourth" },
];

function Harness({ start = 0 }: { start?: number | null }) {
  const [index, setIndex] = useState<number | null>(start);
  return (
    <>
      <button onClick={() => { setIndex(null); }}>close from outside</button>
      <GalleryLightbox images={IMAGES} index={index} onIndexChange={setIndex} />
    </>
  );
}

const key = (name: string) => window.dispatchEvent(new KeyboardEvent("keydown", { key: name }));
const counter = () => within(screen.getByRole("dialog")).getByText(/of 4/).textContent;

describe("GalleryLightbox", () => {
  it("shows the open image with its position", () => {
    render(<Harness start={1} />);
    expect(counter()).toBe("2 of 4");
    expect(within(screen.getByRole("dialog")).getByRole("img", { name: "Second" }).getAttribute("src")).toBe("https://cdn.test/b.jpg");
  });

  it("renders nothing while closed", () => {
    render(<Harness start={null} />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("moves two images for two arrow keys handled before the next render", () => {
    render(<Harness />);
    // One batch: React has not re-rendered between the two events.
    act(() => {
      key("ArrowRight");
      key("ArrowRight");
    });
    expect(counter()).toBe("3 of 4");
    act(() => {
      key("ArrowLeft");
      key("ArrowLeft");
      key("ArrowLeft");
    });
    // From the third image back past the first: wraps to the last.
    expect(counter()).toBe("4 of 4");
  });

  it("does not reopen for a step that arrives after a close", () => {
    render(<Harness />);
    act(() => {
      key("Escape");
      key("ArrowRight");
    });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("steps with the on-screen arrows and closes with the button", () => {
    render(<Harness />);
    const viewer = screen.getByRole("dialog");
    fireEvent.click(within(viewer).getByRole("button", { name: "Next image" }));
    expect(counter()).toBe("2 of 4");
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Previous image" }));
    expect(counter()).toBe("1 of 4");
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Close lightbox" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
