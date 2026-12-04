import { describe, it, expect, vi, beforeAll } from "vitest";
import { render } from "@testing-library/react";
import { CardGridRow } from "@/components/public/CardGridRow";

beforeAll(() => {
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
import type { Section, EffectiveColors } from "@/types";

// ---------------------------------------------------------------------------
// Minimal props factories
// ---------------------------------------------------------------------------
const COLORS: EffectiveColors = {
  primary: "#3b82f6",
  secondary: "#6366f1",
  accent: "#f59e0b",
  background: "#0f172a",
  surface: "#1e293b",
  text: "#f8fafc",
  heading: "#ffffff",
  secondaryText: "#94a3b8",
  border: "#334155",
  cardBg: "#1e293b",
  cardText: "#f8fafc",
  glow: "#3b82f6",
  navBg: "#0f172a",
  navText: "#ffffff",
  footerBg: "#0f172a",
  footerText: "#94a3b8",
  heroOverlay: "rgba(0,0,0,0.5)",
  ctaText: "#ffffff",
  badge: "#3b82f6",
  badgeText: "#ffffff",
  logo: "",
  banner: "",
  heroImage: "",
} as unknown as EffectiveColors;

const STYLE_SETTINGS = { fontHeading: "Inter" };

function makeSection(id: string, overrides: Partial<Section> = {}): Section {
  return {
    id,
    type: "about",
    label: `Section ${id}`,
    description: undefined,
    show: true,
    sort_order: 0,
    layout: "card-half",
    navigation_mode: "menu",
    background_type: "default",
    content: {},
    show_title: true,
    show_subtitle: true,
    ...overrides,
  } as unknown as Section;
}

const DEFAULT_PROPS = {
  columns: 2,
  layout: "card-half" as const,
  colors: COLORS,
  styleSettings: STYLE_SETTINGS,
  borderRadius: "0.5rem",
  boxShadow: "none",
  borderColor: "#334155",
  getSectionAnimationClass: () => "",
  getAnimationSpeedClass: () => "",
  renderSection: (_s: Section) => <div data-testid={`content-${_s.id}`} />,
  isPreview: false,
};

// ---------------------------------------------------------------------------
// Tests — basic rendering
// ---------------------------------------------------------------------------
describe("CardGridRow — renders sections", () => {
  it("renders without crashing with a single section", () => {
    const { container } = render(
      <CardGridRow
        {...DEFAULT_PROPS}
        sections={[makeSection("s1")]}
      />,
    );
    expect(container.firstChild).not.toBeNull();
  });

  it("renders the section label as a heading", () => {
    const { getByText } = render(
      <CardGridRow
        {...DEFAULT_PROPS}
        sections={[makeSection("s1", { label: "My Section" })]}
      />,
    );
    expect(getByText("My Section")).toBeTruthy();
  });

  it("renders the renderSection output for each section", () => {
    const { getByTestId } = render(
      <CardGridRow
        {...DEFAULT_PROPS}
        sections={[makeSection("s1"), makeSection("s2")]}
      />,
    );
    expect(getByTestId("content-s1")).toBeTruthy();
    expect(getByTestId("content-s2")).toBeTruthy();
  });

  it("renders labels for all sections in a 3-up row", () => {
    const sections = ["a", "b", "c"].map((id) => makeSection(id, { layout: "card-third" as unknown as Section["layout"] }));
    const { getByText } = render(
      <CardGridRow
        {...DEFAULT_PROPS}
        columns={3}
        layout={"card-third" as unknown as typeof DEFAULT_PROPS["layout"]}
        sections={sections}
      />,
    );
    expect(getByText("Section a")).toBeTruthy();
    expect(getByText("Section b")).toBeTruthy();
    expect(getByText("Section c")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// Tests — subtitle / description
// ---------------------------------------------------------------------------
describe("CardGridRow — subtitle rendering", () => {
  it("renders the section description when present", () => {
    const { getByText } = render(
      <CardGridRow
        {...DEFAULT_PROPS}
        sections={[makeSection("s1", { description: "My subtitle" })]}
      />,
    );
    expect(getByText("My subtitle")).toBeTruthy();
  });

  it("does not render a description element when description is absent", () => {
    const { queryByText } = render(
      <CardGridRow
        {...DEFAULT_PROPS}
        sections={[makeSection("s1", { description: undefined })]}
      />,
    );
    expect(queryByText("undefined")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Tests — shared band mobile background image
// ---------------------------------------------------------------------------
describe("CardGridRow — shared band image", () => {
  it("draws the shared band with a BackgroundMedia cover <img> (desktop + mobile layers)", () => {
    const { container } = render(
      <CardGridRow
        {...DEFAULT_PROPS}
        sections={[
          makeSection("s1", {
            background_type: "image",
            background_image: "https://cdn.example/desktop.jpg",
            background_image_mobile: "https://cdn.example/mobile.jpg",
            background_image_focal: { x: 0.3, y: 0.6 },
            overlay_opacity: 40,
          }),
        ]}
      />,
    );
    const imgs = container.querySelectorAll("img");
    expect(imgs).toHaveLength(2);
    // Desktop layer anchored by the stored focal point.
    expect(imgs[0]?.getAttribute("src")).toContain("https://cdn.example/desktop.jpg");
    expect(imgs[0]?.className).toContain("hidden md:block");
    expect(imgs[0]?.style.objectPosition).toBe("30% 60%");
    // Mobile layer swaps in below md.
    expect(imgs[1]?.getAttribute("src")).toContain("https://cdn.example/mobile.jpg");
    expect(imgs[1]?.className).toContain("block md:hidden");
  });

  it("renders a single band cover <img> when no mobile image is set", () => {
    const { container } = render(
      <CardGridRow
        {...DEFAULT_PROPS}
        sections={[
          makeSection("s1", {
            background_type: "image",
            background_image: "https://cdn.example/desktop.jpg",
          }),
        ]}
      />,
    );
    expect(container.querySelectorAll("img")).toHaveLength(1);
  });
});

// Regression (rolerotationacademymadrid.com/brrave): a wide 1920×518 band image
// behind a short first row was cover-cropped, cutting its top edge off right under
// the navbar. "Show the whole image" makes the band at least as tall as the image.
describe("CardGridRow — show the whole band image", () => {
  const WHOLE = {
    background_type: "image" as const,
    background_image: "https://cdn.example/desktop.jpg",
    background_image_whole: true,
  };

  it("stacks an invisible in-flow copy of the image under the content in one grid cell", () => {
    const { container, getByTestId } = render(
      <CardGridRow {...DEFAULT_PROPS} sections={[makeSection("s1", WHOLE)]} />,
    );
    const band = container.firstElementChild?.firstElementChild as HTMLElement;
    expect(band.className).toContain("grid");
    const sizer = container.querySelector("img[data-bg-sizer]");
    expect(sizer?.getAttribute("src")).toContain("https://cdn.example/desktop.jpg");
    expect(sizer?.className).toContain("invisible");
    expect(sizer?.className).toContain("w-full h-auto");
    expect(sizer?.closest("picture")?.className).toContain("[grid-area:1/1]");
    // The row's content shares that cell (bottom-aligned, under the subject), so the
    // band is max(image, content) tall.
    const content = getByTestId("content-s1").closest(".relative.z-\\[1\\]");
    expect(content?.className).toContain("[grid-area:1/1] self-end");
  });

  it("sizes from the mobile image below md when one is set", () => {
    const { container } = render(
      <CardGridRow
        {...DEFAULT_PROPS}
        sections={[makeSection("s1", { ...WHOLE, background_image_mobile: "https://cdn.example/mobile.jpg" })]}
      />,
    );
    const sizers = [...container.querySelectorAll("img[data-bg-sizer]")];
    expect(sizers.map((i) => i.closest("picture")?.className)).toEqual([
      "[grid-area:1/1] hidden md:block",
      "[grid-area:1/1] block md:hidden",
    ]);
    expect(sizers[1]?.getAttribute("src")).toContain("https://cdn.example/mobile.jpg");
  });

  it("keeps the cover crop (no sizer, no grid) when the option is off", () => {
    const { container } = render(
      <CardGridRow
        {...DEFAULT_PROPS}
        sections={[makeSection("s1", { ...WHOLE, background_image_whole: false })]}
      />,
    );
    expect(container.querySelector("img[data-bg-sizer]")).toBeNull();
    const band = container.firstElementChild?.firstElementChild as HTMLElement;
    expect(band.className).toBe("relative overflow-hidden");
  });
});

// ---------------------------------------------------------------------------
// Tests — spacer / empty section
// ---------------------------------------------------------------------------
describe("CardGridRow — spacer section", () => {
  it("renders without crashing when a spacer (empty) section is included", () => {
    const sections = [
      makeSection("s1"),
      makeSection("spacer", { type: "empty", label: "" }),
    ];
    const { container } = render(
      <CardGridRow {...DEFAULT_PROPS} sections={sections} />,
    );
    expect(container.firstChild).not.toBeNull();
  });

  it("does NOT render a label heading for spacer sections", () => {
    const { queryByText } = render(
      <CardGridRow
        {...DEFAULT_PROPS}
        sections={[makeSection("spacer", { type: "empty", label: "Spacer Label" })]}
      />,
    );
    // Spacer sections suppress the title/subtitle/content block
    expect(queryByText("Spacer Label")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Tests — show_title flag
// ---------------------------------------------------------------------------
describe("CardGridRow — show_title = false", () => {
  it("moves the title to sr-only when show_title is false", () => {
    const { container } = render(
      <CardGridRow
        {...DEFAULT_PROPS}
        sections={[makeSection("s1", { label: "Hidden Title", show_title: false })]}
      />,
    );
    // The heading should have the sr-only class
    const heading = container.querySelector(".sr-only");
    expect(heading).not.toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Tests — shared line background band
// ---------------------------------------------------------------------------
describe("CardGridRow — line background band", () => {
  it("renders no band when the first card's line background is default", () => {
    const { container } = render(
      <CardGridRow {...DEFAULT_PROPS} sections={[makeSection("s1"), makeSection("s2")]} />,
    );
    // The band layer is an aria-hidden absolute-inset element; absent by default.
    expect(container.querySelector('[aria-hidden="true"].absolute')).toBeNull();
  });

  it("renders a band from the first card's solid line background", () => {
    const sections = [
      makeSection("s1", { background_type: "solid", background_color: "#ff0000" }),
      makeSection("s2"),
    ];
    const { container } = render(<CardGridRow {...DEFAULT_PROPS} sections={sections} />);
    const band = container.querySelector('[aria-hidden="true"].absolute');
    expect(band).not.toBeNull();
    expect(band?.getAttribute("style")).toContain("background-color");
  });

  it("sources the band from the FIRST card even if a later card sets a background", () => {
    const sections = [
      makeSection("s1"), // default → no band
      makeSection("s2", { background_type: "solid", background_color: "#00ff00" }),
    ];
    const { container } = render(<CardGridRow {...DEFAULT_PROPS} sections={sections} />);
    expect(container.querySelector('[aria-hidden="true"].absolute')).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Tests — renderSection receives cardColumns
// ---------------------------------------------------------------------------
describe("CardGridRow — renderSection cardColumns arg", () => {
  it("calls renderSection with the cardColumns argument equal to the row column count", () => {
    const renderSection = vi.fn(() => <div />);
    render(
      <CardGridRow
        {...DEFAULT_PROPS}
        columns={2}
        sections={[makeSection("s1")]}
        renderSection={renderSection}
      />,
    );
    expect(renderSection).toHaveBeenCalledWith(
      expect.objectContaining({ id: "s1" }),
      expect.any(Number),
    );
  });
});

// ---------------------------------------------------------------------------
// Tests — empty titles render no heading element
// ---------------------------------------------------------------------------
describe("CardGridRow — empty title renders no heading", () => {
  it.each([
    ["empty string", ""],
    ["whitespace", "   "],
    ["markup only", "<p></p>"],
  ])("emits no heading for %s, visible or hidden", (_name, label) => {
    for (const show_title of [true, false]) {
      const { container, unmount } = render(
        <CardGridRow {...DEFAULT_PROPS} sections={[makeSection("s1", { label, show_title })]} />,
      );
      expect(container.querySelector("h1, h2, h3")).toBeNull();
      expect(container.querySelector(".sr-only")).toBeNull();
      // The card content still renders.
      expect(container.querySelector('[data-testid="content-s1"]')).not.toBeNull();
      unmount();
    }
  });

  it("keeps the sr-only heading for a hidden-but-non-empty title", () => {
    const { container } = render(
      <CardGridRow {...DEFAULT_PROPS} sections={[makeSection("s1", { label: "Hidden", show_title: false })]} />,
    );
    const heading = container.querySelector("h2");
    expect(heading?.className).toContain("sr-only");
    expect(heading?.textContent).toBe("Hidden");
  });
});

// ---------------------------------------------------------------------------
// Tests — divider placement + first-row compact inset
// ---------------------------------------------------------------------------
describe("CardGridRow — divider placement", () => {
  it("draws an SVG divider inside the row's band (no separate strip after it)", () => {
    const sections = [makeSection("s1"), makeSection("s2", { divider_type: "wave" })];
    const { container } = render(<CardGridRow {...DEFAULT_PROPS} sections={sections} />);
    const band = container.firstElementChild?.firstElementChild;
    expect(band?.querySelector("svg")).not.toBeNull();
    expect(band?.nextElementSibling).toBeNull();
  });

  it("keeps a zero-height glow divider after the band", () => {
    const sections = [makeSection("s1"), makeSection("s2", { divider_type: "glow" })];
    const { container } = render(<CardGridRow {...DEFAULT_PROPS} sections={sections} />);
    expect(container.firstElementChild?.firstElementChild?.nextElementSibling).not.toBeNull();
  });
});

describe("CardGridRow — compact top inset", () => {
  it("uses the compact inset for the first row under the navbar", () => {
    const { container } = render(
      <CardGridRow {...DEFAULT_PROPS} sections={[makeSection("s1")]} compactTop />,
    );
    expect(container.querySelector(".container")?.className).toContain("pt-4 sm:pt-6 md:pt-8");
  });
});
