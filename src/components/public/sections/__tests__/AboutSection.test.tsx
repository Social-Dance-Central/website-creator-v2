import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import AboutSection from "../AboutSection";

describe("AboutSection — default content", () => {
  it("renders the default fallback when no content is provided", () => {
    const { container } = render(<AboutSection />);
    expect(container.textContent).toContain("No content available");
  });

  it("renders the default fallback when content is undefined", () => {
    const { container } = render(<AboutSection content={undefined} />);
    expect(container.textContent).toContain("No content available");
  });
});

describe("AboutSection — with content", () => {
  it("renders the provided HTML content", () => {
    const { container } = render(
      <AboutSection content="<p>Welcome to our dance school.</p>" />,
    );
    expect(container.textContent).toContain("Welcome to our dance school.");
  });

  it("renders rich text content with multiple paragraphs", () => {
    const html = "<p>First paragraph.</p><p>Second paragraph.</p>";
    const { container } = render(<AboutSection content={html} />);
    expect(container.textContent).toContain("First paragraph.");
    expect(container.textContent).toContain("Second paragraph.");
  });

  it("renders an empty string without crashing", () => {
    const { container } = render(<AboutSection content="" />);
    // Empty string still renders the RichTextContent wrapper
    expect(container).toBeTruthy();
  });

  it("renders bold text inside content", () => {
    const { container } = render(
      <AboutSection content="<p><strong>Bold</strong> text.</p>" />,
    );
    expect(container.querySelector("strong")).toBeTruthy();
  });
});
