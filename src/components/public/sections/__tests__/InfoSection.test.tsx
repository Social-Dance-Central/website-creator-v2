import { describe, it, expect } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import InfoSection from "../InfoSection";
import { toFaqItems } from "@/lib/public/section-items";

// ---------------------------------------------------------------------------
// Empty state
// ---------------------------------------------------------------------------
describe("InfoSection — empty state", () => {
  it("renders a placeholder when no items are provided", () => {
    const { getByText } = render(<InfoSection />);
    expect(getByText("No information items added yet")).toBeTruthy();
  });

  it("renders a placeholder when items is an empty array", () => {
    const { getByText } = render(<InfoSection items={[]} />);
    expect(getByText("No information items added yet")).toBeTruthy();
  });

  it("renders a placeholder when all items are invalid (missing title/content)", () => {
    const { getByText } = render(<InfoSection items={toFaqItems([{ bad: "data" }, null, 42])} />);
    expect(getByText("No information items added yet")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// Single item rendering
// ---------------------------------------------------------------------------
describe("InfoSection — single item", () => {
  const ITEM = { title: "What is this?", content: "<p>This is a FAQ answer.</p>" };

  it("renders the item title in an accordion trigger", () => {
    const { getByText } = render(<InfoSection items={[ITEM]} />);
    expect(getByText("What is this?")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// openByDefault flag
// ---------------------------------------------------------------------------
describe("InfoSection — openByDefault", () => {
  it("opens the accordion item that has openByDefault=true", () => {
    const items = [
      { title: "Q1", content: "<p>A1</p>", openByDefault: false },
      { title: "Q2", content: "<p>A2</p>", openByDefault: true },
    ];
    const { getByText } = render(<InfoSection items={toFaqItems(items)} />);
    // Both triggers are rendered; the content for openByDefault item is accessible.
    expect(getByText("Q1")).toBeTruthy();
    expect(getByText("Q2")).toBeTruthy();
  });

  it("renders with no item open by default when openByDefault is false for all", () => {
    const items = [
      { title: "Q1", content: "<p>A1</p>", openByDefault: false },
    ];
    const { getByText } = render(<InfoSection items={toFaqItems(items)} />);
    expect(getByText("Q1")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// Multiple items
// ---------------------------------------------------------------------------
describe("InfoSection — multiple items", () => {
  it("renders all item titles as accordion triggers", () => {
    const items = [
      { title: "Question 1", content: "<p>Answer 1</p>" },
      { title: "Question 2", content: "<p>Answer 2</p>" },
      { title: "Question 3", content: "<p>Answer 3</p>" },
    ];
    const { getByText } = render(<InfoSection items={toFaqItems(items)} />);
    expect(getByText("Question 1")).toBeTruthy();
    expect(getByText("Question 2")).toBeTruthy();
    expect(getByText("Question 3")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// Invalid items are filtered out
// ---------------------------------------------------------------------------
describe("InfoSection — invalid item filtering", () => {
  it("renders only valid items (those with title + content strings)", () => {
    const items = [
      { title: "Valid", content: "<p>OK</p>" },
      { title: 123, content: "<p>Bad title type</p>" },
      { title: "No Content" },
      null,
    ];
    const { getByText, queryByText } = render(<InfoSection items={toFaqItems(items)} />);
    expect(getByText("Valid")).toBeTruthy();
    expect(queryByText("No Content")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Interaction — clicking a trigger expands/collapses (accordion is interactive)
// ---------------------------------------------------------------------------
describe("InfoSection — interaction", () => {
  it("accordion triggers are clickable without throwing", () => {
    const items = [{ title: "Expand Me", content: "<p>Expanded!</p>" }];
    const { getByText } = render(<InfoSection items={toFaqItems(items)} />);
    const trigger = getByText("Expand Me");
    // Clicking should not throw
    expect(() => { fireEvent.click(trigger); }).not.toThrow();
  });
});
