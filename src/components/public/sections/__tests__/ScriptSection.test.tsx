import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import ScriptSection from "@/components/public/sections/ScriptSection";

// ScriptSection renders an empty state or a wrapper div. The <script> injection
// happens via a useEffect that writes to a ref'd div — jsdom does not execute
// injected scripts so we verify structural/CSS class behaviour only.

describe("ScriptSection — empty state", () => {
  it("shows the empty message when no scriptContent is provided", () => {
    const { getByText } = render(<ScriptSection />);
    expect(getByText("No script added yet")).toBeTruthy();
  });

  it("shows the empty message when scriptContent is an empty string", () => {
    const { getByText } = render(<ScriptSection scriptContent="" />);
    expect(getByText("No script added yet")).toBeTruthy();
  });
});

describe("ScriptSection — alignment classes (center default)", () => {
  it("uses justify-center when alignment is center (default)", () => {
    const { container } = render(
      <ScriptSection scriptContent="<p>hi</p>" alignment="center" />,
    );
    expect(container.firstElementChild?.className).toContain("justify-center");
  });

  it("uses justify-start when alignment is left", () => {
    const { container } = render(
      <ScriptSection scriptContent="<p>hi</p>" alignment="left" />,
    );
    expect(container.firstElementChild?.className).toContain("justify-start");
  });

  it("uses justify-end when alignment is right", () => {
    const { container } = render(
      <ScriptSection scriptContent="<p>hi</p>" alignment="right" />,
    );
    expect(container.firstElementChild?.className).toContain("justify-end");
  });
});

describe("ScriptSection — isOriginal / no alignment wrapper", () => {
  it("renders without a flex wrapper when alignment is none", () => {
    const { container } = render(
      <ScriptSection scriptContent="<p>hi</p>" alignment="none" />,
    );
    // When isOriginal, wrapperClass is empty so the outer div has no flex class.
    expect(container.firstElementChild?.className).not.toContain("flex");
  });

  it("renders without a flex wrapper when alignment is falsy/empty", () => {
    const { container } = render(
      <ScriptSection scriptContent="<p>hi</p>" alignment="" />,
    );
    expect(container.firstElementChild?.className).not.toContain("flex");
  });
});

describe("ScriptSection — isFullWidth", () => {
  it("renders with script-container w-full class when isFullWidth", () => {
    const { container } = render(
      <ScriptSection scriptContent="<p>hi</p>" isFullWidth />,
    );
    const scriptDiv = container.querySelector(".script-container");
    expect(scriptDiv?.className).toContain("w-full");
  });

  it("skips the flex wrapper when isFullWidth is set", () => {
    const { container } = render(
      <ScriptSection scriptContent="<p>hi</p>" alignment="center" isFullWidth />,
    );
    // isFullWidth → wrapperClass is overflowClass (no flex).
    expect(container.firstElementChild?.className ?? "").not.toContain("flex");
  });
});

describe("ScriptSection — isHalfWidth", () => {
  it("applies overflow-hidden w-full to the wrapper when isHalfWidth", () => {
    const { container } = render(
      <ScriptSection scriptContent="<p>hi</p>" alignment="center" isHalfWidth />,
    );
    expect(container.firstElementChild?.className).toContain("overflow-hidden");
    expect(container.firstElementChild?.className).toContain("w-full");
  });
});

describe("ScriptSection — non-script HTML content", () => {
  it("renders non-script HTML via SafeHtml when present alongside a script tag", () => {
    const { container } = render(
      <ScriptSection
        scriptContent={"<script>window.__test=1</script><p class='embed-text'>Hello</p>"}
        alignment="center"
      />,
    );
    // SafeHtml renders the non-script content into the light DOM.
    expect(container.querySelector(".embed-text")?.textContent).toBe("Hello");
  });

  it("does not render SafeHtml when content is only a script tag", () => {
    const { container } = render(
      <ScriptSection
        scriptContent={"<script>window.__test=1</script>"}
        alignment="center"
      />,
    );
    // Only whitespace remains after stripping <script> — SafeHtml not rendered.
    // The script-container div is present but SafeHtml sibling is absent.
    expect(container.querySelectorAll(".script-container")).toHaveLength(1);
  });
});
