import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import ImageSection from "../ImageSection";

const IMG = "https://cdn.test/photo.jpg";

describe("ImageSection: empty / no image", () => {
  it("renders a placeholder when image is absent", () => {
    const { getByText } = render(<ImageSection />);
    expect(getByText(/No image selected/i)).toBeTruthy();
  });
});

describe("ImageSection: basic rendering", () => {
  it("renders the image inside a <figure> with no link by default", () => {
    const { container } = render(<ImageSection image={IMG} />);
    expect(container.querySelector("figure img")?.getAttribute("src")).toBe(IMG);
    expect(container.querySelector("a")).toBeNull();
  });

  it("renders the caption below the image and decodes entities", () => {
    const { getByText } = render(<ImageSection image={IMG} caption="Jazz &amp; Blues" />);
    expect(getByText("Jazz & Blues")).toBeTruthy();
  });

  it("uses alt text on the img", () => {
    const { container } = render(<ImageSection image={IMG} altText="A dancer" />);
    expect(container.querySelector("img")?.getAttribute("alt")).toBe("A dancer");
  });
});

describe("ImageSection: on-click link", () => {
  it("wraps the image in an external anchor for a url link", () => {
    const { container } = render(
      <ImageSection image={IMG} linkType="url" linkTarget="https://example.com" />,
    );
    const anchor = container.querySelector("a");
    expect(anchor).not.toBeNull();
    expect(anchor?.getAttribute("href")).toBe("https://example.com");
    expect(anchor?.getAttribute("target")).toBe("_blank");
    expect(anchor?.getAttribute("rel")).toBe("noopener noreferrer");
    // The image lives inside the anchor.
    expect(anchor?.querySelector("img")).not.toBeNull();
  });

  it("builds a root-anchored fragment href for a scroll-to-section link", () => {
    const { container } = render(
      <ImageSection image={IMG} linkType="scroll-to-section" linkTarget="sec-1" />,
    );
    expect(container.querySelector("a")?.getAttribute("href")).toBe("/#section-sec-1");
  });

  it("resolves an internal-page href for a /slug url target", () => {
    const { container } = render(
      <ImageSection image={IMG} linkType="url" linkTarget="/events" />,
    );
    const anchor = container.querySelector("a");
    expect(anchor?.getAttribute("href")).toBe("/events");
    // Internal links are not new-tab.
    expect(anchor?.getAttribute("target")).toBeNull();
  });

  it("keeps the caption outside the anchor", () => {
    const { container } = render(
      <ImageSection image={IMG} caption="My caption" linkType="url" linkTarget="https://example.com" />,
    );
    const anchor = container.querySelector("a");
    expect(anchor?.textContent).not.toContain("My caption");
    expect(container.querySelector("figcaption")?.textContent).toBe("My caption");
  });

  it("does not render an anchor when linkTarget is empty", () => {
    const { container } = render(
      <ImageSection image={IMG} linkType="url" linkTarget="" />,
    );
    expect(container.querySelector("a")).toBeNull();
  });
});
