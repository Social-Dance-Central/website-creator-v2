/**
 * HtmlBlockSection tests.
 * SafeHtml renders in shadow DOM when the html contains a <style> tag.
 * In jsdom, attachShadow is available but shadowRoot.innerHTML is not always
 * traversable — we assert structural/class behaviour rather than shadow-DOM text.
 */
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import HtmlBlockSection from "../HtmlBlockSection";

describe("HtmlBlockSection — empty state", () => {
  it("renders the empty state message when no htmlContent is provided", () => {
    const { getByText } = render(<HtmlBlockSection />);
    expect(getByText("No HTML content added yet")).toBeTruthy();
  });

  it("renders the empty state message when htmlContent is an empty string", () => {
    const { getByText } = render(<HtmlBlockSection htmlContent="" />);
    expect(getByText("No HTML content added yet")).toBeTruthy();
  });
});

describe("HtmlBlockSection — title rendering", () => {
  it("renders the title in an h3 when title is provided", () => {
    const { getByRole } = render(
      <HtmlBlockSection title="My Block" htmlContent="<p>Hello</p>" />,
    );
    expect(getByRole("heading", { level: 3, name: "My Block" })).toBeTruthy();
  });

  it("does not render an h3 when no title is provided", () => {
    const { container } = render(
      <HtmlBlockSection htmlContent="<p>Hello</p>" />,
    );
    expect(container.querySelector("h3")).toBeNull();
  });
});

describe("HtmlBlockSection — alignment variants", () => {
  it("uses flex justify-start for left alignment", () => {
    const { container } = render(
      <HtmlBlockSection htmlContent="<p>Hi</p>" alignment="left" />,
    );
    const wrapper = container.firstChild as HTMLElement;
    expect(wrapper.className).toContain("justify-start");
  });

  it("uses flex justify-end for right alignment", () => {
    const { container } = render(
      <HtmlBlockSection htmlContent="<p>Hi</p>" alignment="right" />,
    );
    const wrapper = container.firstChild as HTMLElement;
    expect(wrapper.className).toContain("justify-end");
  });

  it("uses flex justify-center for center alignment (default)", () => {
    const { container } = render(
      <HtmlBlockSection htmlContent="<p>Hi</p>" />,
    );
    const wrapper = container.firstChild as HTMLElement;
    expect(wrapper.className).toContain("justify-center");
  });

  it("renders without a flex wrapper when alignment is 'none'", () => {
    const { container } = render(
      <HtmlBlockSection htmlContent="<p>Hi</p>" alignment="none" />,
    );
    const wrapper = container.firstChild as HTMLElement;
    // "none" or isFullWidth uses space-y-4 wrapper, not a flex wrapper
    expect(wrapper.className).toContain("space-y-4");
    expect(wrapper.className).not.toContain("justify-");
  });

  it("renders without a flex wrapper when isFullWidth is true", () => {
    const { container } = render(
      <HtmlBlockSection htmlContent="<p>Hi</p>" isFullWidth={true} />,
    );
    const wrapper = container.firstChild as HTMLElement;
    expect(wrapper.className).toContain("space-y-4");
    expect(wrapper.className).not.toContain("justify-");
  });
});

describe("HtmlBlockSection — content rendering", () => {
  it("renders SafeHtml for non-empty htmlContent in center alignment", () => {
    const { container } = render(
      <HtmlBlockSection htmlContent="<p>Some content</p>" alignment="center" />,
    );
    // SafeHtml renders with a class that includes html-block-content
    const htmlBlock = container.querySelector(".html-block-content");
    expect(htmlBlock).not.toBeNull();
  });

  it("renders SafeHtml for non-empty htmlContent in full-width mode", () => {
    const { container } = render(
      <HtmlBlockSection htmlContent="<p>Full width</p>" isFullWidth={true} />,
    );
    const htmlBlock = container.querySelector(".html-block-content");
    expect(htmlBlock).not.toBeNull();
  });

  it("renders the title in full-width mode when title and htmlContent are both provided", () => {
    const { getByRole } = render(
      <HtmlBlockSection title="Full Title" htmlContent="<p>Body</p>" isFullWidth={true} />,
    );
    expect(getByRole("heading", { level: 3, name: "Full Title" })).toBeTruthy();
  });

  it("renders the empty state in full-width mode when htmlContent is missing", () => {
    const { getByText } = render(
      <HtmlBlockSection isFullWidth={true} />,
    );
    expect(getByText("No HTML content added yet")).toBeTruthy();
  });
});
