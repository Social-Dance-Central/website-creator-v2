import { describe, it, expect, vi } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import AttributesSection from "@/components/public/sections/AttributesSection";
import { PreviewNavProvider } from "@/components/public/PreviewNavContext";
import { toAttributeItems } from "@/lib/public/section-items";

// AttributesSection calls usePreviewNav() — no provider = null (no intercept).

describe("AttributesSection — empty state", () => {
  it("shows the empty message when no attributes are provided", () => {
    const { getByText } = render(<AttributesSection />);
    expect(getByText("No attributes added yet")).toBeTruthy();
  });

  it("shows the empty message when the attributes array is empty", () => {
    const { getByText } = render(<AttributesSection attributes={[]} />);
    expect(getByText("No attributes added yet")).toBeTruthy();
  });

  it("skips null and non-object items in the array", () => {
    const { getByText } = render(
      <AttributesSection attributes={toAttributeItems([null, 42, { label: "Valid" }])} />,
    );
    expect(getByText("Valid")).toBeTruthy();
  });

  it("skips object items that have no label string", () => {
    const { getByText } = render(
      <AttributesSection attributes={toAttributeItems([{ icon: "Star" }, { label: "Good" }])} />,
    );
    expect(getByText("Good")).toBeTruthy();
  });
});

describe("AttributesSection — string items", () => {
  it("renders a string item as a label", () => {
    const { getByText } = render(
      <AttributesSection attributes={toAttributeItems(["Dance Studio"])} />,
    );
    expect(getByText("Dance Studio")).toBeTruthy();
  });
});

describe("AttributesSection — URL items (links)", () => {
  it("renders items with url as anchor tags", () => {
    const { getByRole } = render(
      <AttributesSection
        attributes={[{ label: "Visit Us", url: "https://example.com" }]}
      />,
    );
    expect(getByRole("link", { name: /Visit Us/ })).toBeTruthy();
  });

  it("sets href correctly on link items", () => {
    const { getByRole } = render(
      <AttributesSection
        attributes={[{ label: "Click", url: "https://example.com" }]}
      />,
    );
    expect(getByRole("link", { name: /Click/ }).getAttribute("href")).toBe(
      "https://example.com",
    );
  });

  it("opens external links in a new tab with rel=noopener noreferrer", () => {
    const { getByRole } = render(
      <AttributesSection
        attributes={[{ label: "External", url: "https://external.com" }]}
      />,
    );
    const link = getByRole("link", { name: /External/ });
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
  });
});

describe("AttributesSection — span items (no URL)", () => {
  it("renders items without url as spans, not links", () => {
    const { container, getByText } = render(
      <AttributesSection attributes={[{ label: "No Link" }]} />,
    );
    expect(getByText("No Link")).toBeTruthy();
    expect(container.querySelector("a")).toBeNull();
  });
});

describe("AttributesSection — alignment", () => {
  it("uses justify-start for left alignment (default)", () => {
    const { container } = render(
      <AttributesSection attributes={[{ label: "Item" }]} alignment="left" />,
    );
    expect(container.firstElementChild?.className).toContain("justify-start");
  });

  it("uses justify-center for center alignment", () => {
    const { container } = render(
      <AttributesSection attributes={[{ label: "Item" }]} alignment="center" />,
    );
    expect(container.firstElementChild?.className).toContain("justify-center");
  });

  it("uses justify-end for right alignment", () => {
    const { container } = render(
      <AttributesSection attributes={[{ label: "Item" }]} alignment="right" />,
    );
    expect(container.firstElementChild?.className).toContain("justify-end");
  });

  it("defaults to justify-start for unknown alignment values", () => {
    const { container } = render(
      <AttributesSection attributes={[{ label: "Item" }]} alignment="unknown" />,
    );
    expect(container.firstElementChild?.className).toContain("justify-start");
  });
});

describe("AttributesSection — staggered one-by-one reveal", () => {
  it("does not add the entrance class or a delay when revealStagger is off (default)", () => {
    const { getByText } = render(
      <AttributesSection attributes={[{ label: "One" }, { label: "Two" }]} />,
    );
    const first = getByText("One").closest("span, a") as HTMLElement;
    expect(first.className).not.toContain("animate-fade-in-up");
    expect(first.style.animationDelay).toBe("");
  });

  it("adds the entrance class to every item when revealStagger is on", () => {
    const { getByText } = render(
      <AttributesSection
        attributes={[{ label: "One" }, { label: "Two" }, { label: "Three" }]}
        revealStagger
      />,
    );
    for (const label of ["One", "Two", "Three"]) {
      const el = getByText(label).closest("span, a") as HTMLElement;
      expect(el.className).toContain("animate-fade-in-up");
    }
  });

  it("gives each item an increasing animation-delay (120ms apart) when staggered", () => {
    const { getByText } = render(
      <AttributesSection
        attributes={[{ label: "One" }, { label: "Two" }, { label: "Three" }]}
        revealStagger
      />,
    );
    expect((getByText("One").closest("span, a") as HTMLElement).style.animationDelay).toBe("0ms");
    expect((getByText("Two").closest("span, a") as HTMLElement).style.animationDelay).toBe("120ms");
    expect((getByText("Three").closest("span, a") as HTMLElement).style.animationDelay).toBe("240ms");
  });

  it("staggers link items too (anchors carry the entrance class and delay)", () => {
    const { getByRole } = render(
      <AttributesSection
        attributes={[
          { label: "First", url: "https://a.com" },
          { label: "Second", url: "https://b.com" },
        ]}
        revealStagger
      />,
    );
    const second = getByRole("link", { name: /Second/ });
    expect(second.className).toContain("animate-fade-in-up");
    expect(second.style.animationDelay).toBe("120ms");
  });
});

describe("AttributesSection — preview intercept (internal paths)", () => {
  it("calls previewNavigate for internal paths when a PreviewNavProvider is present", () => {
    const previewNavigate = vi.fn();
    const { getByRole } = render(
      <PreviewNavProvider value={previewNavigate}>
        <AttributesSection
          attributes={[{ label: "About", url: "/about" }]}
        />
      </PreviewNavProvider>,
    );
    fireEvent.click(getByRole("link", { name: /About/ }));
    expect(previewNavigate).toHaveBeenCalledWith("about");
  });
});
