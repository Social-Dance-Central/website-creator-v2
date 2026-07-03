import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import ShortcodeSection from "@/components/public/sections/ShortcodeSection";

// ShortcodeSection is structurally identical to ScriptSection (same props, same
// rendering logic, different container class name). We mirror ScriptSection's
// tests and add shortcode-specific class assertions.

describe("ShortcodeSection — empty state", () => {
  it("shows the empty message when no shortcodeContent is provided", () => {
    const { getByText } = render(<ShortcodeSection />);
    expect(getByText("No shortcode added yet")).toBeTruthy();
  });

  it("shows the empty message when shortcodeContent is an empty string", () => {
    const { getByText } = render(<ShortcodeSection shortcodeContent="" />);
    expect(getByText("No shortcode added yet")).toBeTruthy();
  });
});

describe("ShortcodeSection — alignment classes", () => {
  it("uses justify-center for center alignment (default)", () => {
    const { container } = render(
      <ShortcodeSection shortcodeContent="<p>hi</p>" alignment="center" />,
    );
    expect(container.firstElementChild?.className).toContain("justify-center");
  });

  it("uses justify-start for left alignment", () => {
    const { container } = render(
      <ShortcodeSection shortcodeContent="<p>hi</p>" alignment="left" />,
    );
    expect(container.firstElementChild?.className).toContain("justify-start");
  });

  it("uses justify-end for right alignment", () => {
    const { container } = render(
      <ShortcodeSection shortcodeContent="<p>hi</p>" alignment="right" />,
    );
    expect(container.firstElementChild?.className).toContain("justify-end");
  });
});

describe("ShortcodeSection — isOriginal / no wrapper", () => {
  it("renders without a flex wrapper when alignment is none", () => {
    const { container } = render(
      <ShortcodeSection shortcodeContent="<p>hi</p>" alignment="none" />,
    );
    expect(container.firstElementChild?.className).not.toContain("flex");
  });

  it("renders without a flex wrapper when alignment is empty string", () => {
    const { container } = render(
      <ShortcodeSection shortcodeContent="<p>hi</p>" alignment="" />,
    );
    expect(container.firstElementChild?.className).not.toContain("flex");
  });
});

describe("ShortcodeSection — isFullWidth", () => {
  it("applies shortcode-container w-full when isFullWidth is set", () => {
    const { container } = render(
      <ShortcodeSection shortcodeContent="<p>hi</p>" isFullWidth />,
    );
    const div = container.querySelector(".shortcode-container");
    expect(div?.className).toContain("w-full");
  });

  it("skips the flex wrapper when isFullWidth is set", () => {
    const { container } = render(
      <ShortcodeSection
        shortcodeContent="<p>hi</p>"
        alignment="center"
        isFullWidth
      />,
    );
    expect(container.firstElementChild?.className ?? "").not.toContain("flex");
  });
});

describe("ShortcodeSection — isHalfWidth", () => {
  it("applies overflow-hidden w-full when isHalfWidth is set", () => {
    const { container } = render(
      <ShortcodeSection
        shortcodeContent="<p>hi</p>"
        alignment="center"
        isHalfWidth
      />,
    );
    expect(container.firstElementChild?.className).toContain("overflow-hidden");
    expect(container.firstElementChild?.className).toContain("w-full");
  });

  it("applies w-full to the shortcode-container when isHalfWidth and isOriginal", () => {
    const { container } = render(
      <ShortcodeSection
        shortcodeContent="<p>hi</p>"
        alignment="none"
        isHalfWidth
      />,
    );
    const div = container.querySelector(".shortcode-container");
    expect(div?.className).toContain("w-full");
  });
});

describe("ShortcodeSection — container class name", () => {
  it("uses shortcode-container (not script-container) as the class name", () => {
    const { container } = render(
      <ShortcodeSection shortcodeContent="<p>hi</p>" />,
    );
    expect(container.querySelector(".shortcode-container")).toBeTruthy();
    expect(container.querySelector(".script-container")).toBeNull();
  });

  it("applies max-w-4xl for the non-original, non-full-width path", () => {
    const { container } = render(
      <ShortcodeSection shortcodeContent="<p>hi</p>" alignment="center" />,
    );
    const div = container.querySelector(".shortcode-container");
    expect(div?.className).toContain("max-w-4xl");
  });
});

describe("ShortcodeSection — non-script HTML rendered via SafeHtml", () => {
  it("renders non-script content alongside the shortcode container", () => {
    const { container } = render(
      <ShortcodeSection
        shortcodeContent={"<script>window.__x=1</script><span class='sc-text'>World</span>"}
        alignment="center"
      />,
    );
    expect(container.querySelector(".sc-text")?.textContent).toBe("World");
  });

  it("does not render SafeHtml when only a script tag is present", () => {
    const { container } = render(
      <ShortcodeSection
        shortcodeContent={"<script>window.__x=1</script>"}
        alignment="center"
      />,
    );
    expect(container.querySelectorAll(".shortcode-container")).toHaveLength(1);
  });
});
