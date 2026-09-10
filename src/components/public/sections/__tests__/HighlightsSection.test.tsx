import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import HighlightsSection from "../HighlightsSection";
import { toHighlightItems } from "@/lib/public/section-items";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function makeHighlight(text: string, icon?: string) {
  return { text, icon };
}

const BASIC_HIGHLIGHTS = [
  makeHighlight("First highlight"),
  makeHighlight("Second highlight"),
  makeHighlight("Third highlight"),
];

// ---------------------------------------------------------------------------
// Tests — empty state
// ---------------------------------------------------------------------------
describe("HighlightsSection — empty state", () => {
  it("renders the empty state message when highlights is undefined", () => {
    const { getByText } = render(<HighlightsSection />);
    expect(getByText("No highlights added yet")).toBeTruthy();
  });

  it("renders the empty state message when highlights is an empty array", () => {
    const { getByText } = render(<HighlightsSection highlights={[]} />);
    expect(getByText("No highlights added yet")).toBeTruthy();
  });

  it("filters out malformed highlight items that lack a text field", () => {
    const { getByText } = render(
      <HighlightsSection highlights={toHighlightItems([{ notText: "foo" }, null, 42])} />,
    );
    // All items filtered → empty state
    expect(getByText("No highlights added yet")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// Tests — default (card/wrap) layout
// ---------------------------------------------------------------------------
describe("HighlightsSection — card layout (default)", () => {
  it("renders the text of each highlight", () => {
    const { getByText } = render(<HighlightsSection highlights={BASIC_HIGHLIGHTS} />);
    expect(getByText("First highlight")).toBeTruthy();
    expect(getByText("Second highlight")).toBeTruthy();
    expect(getByText("Third highlight")).toBeTruthy();
  });

  it("renders an icon element for each highlight", () => {
    const { container } = render(<HighlightsSection highlights={BASIC_HIGHLIGHTS} />);
    // Each highlight has a wrapper div with an svg icon
    const icons = container.querySelectorAll("svg");
    expect(icons.length).toBeGreaterThanOrEqual(BASIC_HIGHLIGHTS.length);
  });

  it("applies left-justify class by default", () => {
    const { container } = render(<HighlightsSection highlights={BASIC_HIGHLIGHTS} />);
    const wrapper = container.firstChild as HTMLElement;
    expect(wrapper.className).toContain("justify-start");
  });

  it("applies center-justify class when alignment is center", () => {
    const { container } = render(
      <HighlightsSection highlights={BASIC_HIGHLIGHTS} alignment="center" />,
    );
    const wrapper = container.firstChild as HTMLElement;
    expect(wrapper.className).toContain("justify-center");
  });

  it("applies right-justify class when alignment is right", () => {
    const { container } = render(
      <HighlightsSection highlights={BASIC_HIGHLIGHTS} alignment="right" />,
    );
    const wrapper = container.firstChild as HTMLElement;
    expect(wrapper.className).toContain("justify-end");
  });
});

// ---------------------------------------------------------------------------
// Tests — stacked (lines) layout
// ---------------------------------------------------------------------------
describe("HighlightsSection — lines layout", () => {
  it("renders each highlight in the lines display mode", () => {
    const { getByText } = render(
      <HighlightsSection highlights={BASIC_HIGHLIGHTS} displayMode="lines" />,
    );
    expect(getByText("First highlight")).toBeTruthy();
    expect(getByText("Third highlight")).toBeTruthy();
  });

  it("uses a flex-col wrapper for stacked layout", () => {
    const { container } = render(
      <HighlightsSection highlights={BASIC_HIGHLIGHTS} displayMode="lines" />,
    );
    const wrapper = container.firstChild as HTMLElement;
    expect(wrapper.className).toContain("flex-col");
  });

  it("applies self-center alignment in lines mode when alignment is center", () => {
    const { container } = render(
      <HighlightsSection
        highlights={BASIC_HIGHLIGHTS}
        displayMode="lines"
        alignment="center"
      />,
    );
    // Individual items get self-center
    const items = container.querySelectorAll("[class*='self-center']");
    expect(items.length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// Tests — named icon
// ---------------------------------------------------------------------------
describe("HighlightsSection — icon variants", () => {
  it("renders without error when a highlight specifies a named icon", () => {
    const { container } = render(
      <HighlightsSection
        highlights={[makeHighlight("With icon", "Star")]}
      />,
    );
    expect(container.querySelector("svg")).toBeTruthy();
  });

  it("renders without error when a highlight has no icon (falls back to default)", () => {
    const { container } = render(
      <HighlightsSection highlights={[makeHighlight("No icon")]} />,
    );
    expect(container.querySelector("svg")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// Tests — cardColumns prop
// ---------------------------------------------------------------------------
describe("HighlightsSection — cardColumns prop", () => {
  it("renders all highlights when cardColumns is set (card-grid context)", () => {
    const { getAllByText } = render(
      <HighlightsSection highlights={BASIC_HIGHLIGHTS} cardColumns={2} />,
    );
    // Each highlight text should appear once
    expect(getAllByText(/highlight/).length).toBe(3);
  });
});
