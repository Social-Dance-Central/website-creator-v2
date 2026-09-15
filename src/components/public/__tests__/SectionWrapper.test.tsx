import { describe, it, expect, vi, beforeAll } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import { SectionWrapper } from "@/components/public/SectionWrapper";

beforeAll(() => {
  // useScrollReveal uses matchMedia
  if (!window.matchMedia) {
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
  }
});

const DEFAULT_PROPS = {
  id: "test-section",
  layout: "card" as const,
  backgroundType: "default" as const,
  children: <span>Hello World</span>,
};

describe("SectionWrapper — renders children", () => {
  it("renders children in the card layout", () => {
    const { getByText } = render(<SectionWrapper {...DEFAULT_PROPS} />);
    expect(getByText("Hello World")).toBeTruthy();
  });

  it("renders children in the full-width layout", () => {
    const { getByText } = render(
      <SectionWrapper {...DEFAULT_PROPS} layout="full-width" />,
    );
    expect(getByText("Hello World")).toBeTruthy();
  });

  it("renders children in a card-half (card-grid) layout", () => {
    const { getByText } = render(
      <SectionWrapper {...DEFAULT_PROPS} layout="card-half" />,
    );
    expect(getByText("Hello World")).toBeTruthy();
  });
});

describe("SectionWrapper — section id", () => {
  it("sets the section- id on the root element for anchor navigation", () => {
    const { container } = render(
      <SectionWrapper {...DEFAULT_PROPS} id="hero" />,
    );
    expect(container.querySelector("#section-hero")).not.toBeNull();
  });
});

describe("SectionWrapper — background styles", () => {
  it("applies a solid background color when backgroundType is solid", () => {
    const { container } = render(
      <SectionWrapper
        {...DEFAULT_PROPS}
        backgroundType="solid"
        backgroundColor="#ff0000"
      />,
    );
    const section = container.querySelector("section");
    expect(section?.getAttribute("style")).toContain("background-color");
  });

  it("applies a gradient background when backgroundType is gradient", () => {
    const { container } = render(
      <SectionWrapper
        {...DEFAULT_PROPS}
        backgroundType="gradient"
        gradientStart="#ff0000"
        gradientEnd="#0000ff"
      />,
    );
    const section = container.querySelector("section");
    expect(section?.getAttribute("style")).toContain("linear-gradient");
  });

  it("applies a background image when backgroundType is image and an image is provided", () => {
    const { container } = render(
      <SectionWrapper
        {...DEFAULT_PROPS}
        backgroundType="image"
        backgroundImage="https://example.com/bg.jpg"
      />,
    );
    const section = container.querySelector("section");
    expect(section?.getAttribute("style")).toContain("https://example.com/bg.jpg");
  });

  it("emits a scoped mobile media query when backgroundImageMobile is set", () => {
    const { container } = render(
      <SectionWrapper
        {...DEFAULT_PROPS}
        id="mob"
        backgroundType="image"
        backgroundImage="https://example.com/desktop.jpg"
        backgroundImageMobile="https://example.com/mobile.jpg"
        overlayOpacity={40}
      />,
    );
    // Desktop image stays inline on the <section>.
    const section = container.querySelector("#section-mob");
    expect(section?.getAttribute("style")).toContain("https://example.com/desktop.jpg");
    // A scoped <style> overrides it below 768px, targeting this section only.
    const style = container.querySelector("style");
    expect(style?.textContent).toContain("@media (max-width: 767.98px)");
    expect(style?.textContent).toContain("#section-mob{");
    expect(style?.textContent).toContain('url("https://example.com/mobile.jpg")');
    // Overlay opacity matches the desktop layer (40% → 0.4).
    expect(style?.textContent).toContain("rgba(0, 0, 0, 0.4)");
  });

  it("emits no mobile <style> when backgroundImageMobile is unset", () => {
    const { container } = render(
      <SectionWrapper
        {...DEFAULT_PROPS}
        backgroundType="image"
        backgroundImage="https://example.com/desktop.jpg"
      />,
    );
    expect(container.querySelector("style")).toBeNull();
  });
});

describe("SectionWrapper — edit button in preview mode", () => {
  it("does not render the edit button when isPreview is false", () => {
    const { queryByRole } = render(
      <SectionWrapper
        {...DEFAULT_PROPS}
        isPreview={false}
        onEditSection={vi.fn()}
      />,
    );
    expect(queryByRole("button", { name: "Edit section" })).toBeNull();
  });

  it("renders the edit button when isPreview is true and onEditSection is provided", () => {
    const { getByRole } = render(
      <SectionWrapper
        {...DEFAULT_PROPS}
        isPreview={true}
        onEditSection={vi.fn()}
      />,
    );
    expect(getByRole("button", { name: "Edit section" })).toBeTruthy();
  });

  it("calls onEditSection with the section id when the edit button is clicked", () => {
    const onEdit = vi.fn();
    const { getByRole } = render(
      <SectionWrapper
        {...DEFAULT_PROPS}
        id="my-section"
        isPreview={true}
        onEditSection={onEdit}
      />,
    );
    fireEvent.click(getByRole("button", { name: "Edit section" }));
    expect(onEdit).toHaveBeenCalledWith("my-section");
  });
});

describe("SectionWrapper — onClick handler", () => {
  it("calls onClick when the section is clicked", () => {
    const onClick = vi.fn();
    const { container } = render(
      <SectionWrapper {...DEFAULT_PROPS} onClick={onClick} />,
    );
    fireEvent.click(container.querySelector("section")!);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe("SectionWrapper — card background", () => {
  // The card box is the blurred, bordered inner div (non-borderless card chrome).
  const cardBox = (container: HTMLElement) => container.querySelector(".backdrop-blur-sm");

  it("uses the theme card fill by default (color-mix)", () => {
    const { container } = render(<SectionWrapper {...DEFAULT_PROPS} layout="card" />);
    expect(cardBox(container)?.getAttribute("style")).toContain("color-mix");
  });

  it("applies a solid card background instead of the theme fill", () => {
    const { container } = render(
      <SectionWrapper
        {...DEFAULT_PROPS}
        layout="card"
        cardBackgroundType="solid"
        cardBackgroundColor="#00ff00"
      />,
    );
    const style = cardBox(container)?.getAttribute("style") ?? "";
    expect(style).not.toContain("color-mix");
    expect(style).toContain("background-color");
  });

  it("transparent card fill keeps the border but removes the shadow/glow effect", () => {
    const { container } = render(
      <SectionWrapper
        {...DEFAULT_PROPS}
        layout="card-half"
        cardBackgroundType="transparent"
        cardEffectStyle="glow-medium"
      />,
    );
    const box = cardBox(container);
    expect(box?.getAttribute("style")).toContain("transparent");
    expect(box?.className).toContain("border"); // border retained
    expect(box?.className).not.toContain("card-glow"); // effect removed
    expect(box?.getAttribute("style") ?? "").not.toContain("box-shadow");
  });

  it("cardHideBorder makes the card transparent: no border AND no effect (keeps blur + fill)", () => {
    const { container } = render(
      <SectionWrapper
        {...DEFAULT_PROPS}
        layout="card"
        cardHideBorder
        cardEffectStyle="glow-strong"
      />,
    );
    const box = cardBox(container);
    expect(box).not.toBeNull();
    expect(box?.className.split(/\s+/)).not.toContain("border");
    expect(box?.className).not.toContain("card-glow"); // glow effect removed
    expect(box?.getAttribute("style") ?? "").not.toContain("box-shadow");
    // Base chrome (blur) + the fill are kept.
    expect(box?.className).toContain("backdrop-blur-sm");
    expect(box?.getAttribute("style") ?? "").not.toContain("border-color");
  });

  it("keeps the theme border and shadow effect by default", () => {
    const { container } = render(
      <SectionWrapper {...DEFAULT_PROPS} layout="card" cardEffectStyle="shadow-strong" />,
    );
    const box = cardBox(container);
    expect(box?.className.split(/\s+/)).toContain("border");
    expect(box?.getAttribute("style") ?? "").toContain("box-shadow");
  });

  it("does NOT paint the section (line) background onto a card-grid card", () => {
    // In a grid, the section background is drawn behind the row by CardGridRow,
    // never on the card box — so the card keeps the theme fill here.
    const { container } = render(
      <SectionWrapper
        {...DEFAULT_PROPS}
        layout="card-half"
        backgroundType="solid"
        backgroundColor="#ff0000"
      />,
    );
    expect(cardBox(container)?.getAttribute("style")).toContain("color-mix");
  });
});

describe("SectionWrapper — hostsEmbed (flicker-safe embed cards)", () => {
  // The card box always sets border-radius inline in both card branches, so it
  // is selectable whether or not the blur/lift chrome is present.
  const cardBox = (container: HTMLElement) =>
    container.querySelector('[style*="border-radius"]');

  it("drops backdrop-blur + hover-lift on an embed-hosting card, keeping border + fill", () => {
    const { container } = render(
      <SectionWrapper {...DEFAULT_PROPS} layout="card" hostsEmbed />,
    );
    const box = cardBox(container);
    expect(box).not.toBeNull();
    expect(box?.className).not.toContain("backdrop-blur-sm");
    expect(box?.className).not.toContain("hover-lift-effect");
    expect(box?.className.split(/\s+/)).toContain("border"); // frame retained
    expect(box?.getAttribute("style")).toContain("color-mix"); // theme fill retained
  });

  it("drops the chrome on an embed-hosting card-grid card too", () => {
    const { container } = render(
      <SectionWrapper {...DEFAULT_PROPS} layout="card-half" hostsEmbed />,
    );
    const box = cardBox(container);
    expect(box?.className).not.toContain("backdrop-blur-sm");
    expect(box?.className).not.toContain("hover-lift-effect");
  });

  it("keeps backdrop-blur + hover-lift on a normal (non-embed) card", () => {
    const { container } = render(
      <SectionWrapper {...DEFAULT_PROPS} layout="card" />,
    );
    const box = cardBox(container);
    expect(box?.className).toContain("backdrop-blur-sm");
    expect(box?.className).toContain("hover-lift-effect");
  });
});

describe("SectionWrapper — divider", () => {
  it("renders a divider element when dividerType is wave", () => {
    const { container } = render(
      <SectionWrapper
        {...DEFAULT_PROPS}
        layout="card"
        dividerType="wave"
        dividerColor="#123456"
      />,
    );
    // SectionDivider renders an svg or a div after the section
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
  });

  it("does not render a divider when dividerType is none", () => {
    const { container } = render(
      <SectionWrapper {...DEFAULT_PROPS} layout="card" dividerType="none" />,
    );
    expect(container.querySelector("svg")).toBeNull();
  });
});
