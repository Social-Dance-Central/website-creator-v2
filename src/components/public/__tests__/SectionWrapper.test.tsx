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

  it("renders a BackgroundMedia cover <img> when backgroundType is image and an image is provided", () => {
    const { container } = render(
      <SectionWrapper
        {...DEFAULT_PROPS}
        backgroundType="image"
        backgroundImage="https://example.com/bg.jpg"
        backgroundImageFocal={{ x: 0.25, y: 0.75 }}
      />,
    );
    // The image is now a shared cover-image layer (<img object-cover>), not an
    // inline CSS background-image, anchored by the stored focal point.
    const img = container.querySelector("img");
    expect(img?.getAttribute("src")).toContain("https://example.com/bg.jpg");
    expect(img?.className).toContain("object-cover");
    expect(img?.style.objectPosition).toBe("25% 75%");
    // No inline background-image on the <section> anymore.
    expect(container.querySelector("section")?.getAttribute("style") ?? "").not.toContain(
      "https://example.com/bg.jpg",
    );
  });

  it("stacks a mobile cover <img> with its own focal when backgroundImageMobile is set", () => {
    const { container } = render(
      <SectionWrapper
        {...DEFAULT_PROPS}
        id="mob"
        backgroundType="image"
        backgroundImage="https://example.com/desktop.jpg"
        backgroundImageMobile="https://example.com/mobile.jpg"
        backgroundImageFocal={{ x: 0.5, y: 0.2 }}
        backgroundImageMobileFocal={{ x: 0.5, y: 0.8 }}
        overlayOpacity={40}
      />,
    );
    const imgs = container.querySelectorAll("img");
    expect(imgs).toHaveLength(2);
    // Desktop layer: ≥ md only, its own focal.
    expect(imgs[0]?.getAttribute("src")).toContain("https://example.com/desktop.jpg");
    expect(imgs[0]?.className).toContain("hidden md:block");
    expect(imgs[0]?.style.objectPosition).toBe("50% 20%");
    // Mobile layer: below md, its own focal.
    expect(imgs[1]?.getAttribute("src")).toContain("https://example.com/mobile.jpg");
    expect(imgs[1]?.className).toContain("block md:hidden");
    expect(imgs[1]?.style.objectPosition).toBe("50% 80%");
    // The overlay carries the section's overlay opacity (40% → 0.4).
    const overlay = Array.from(container.querySelectorAll("div")).find(
      (d) => d.style.opacity === "0.4",
    );
    expect(overlay).toBeTruthy();
  });

  it("shows the whole image: the section is a grid stacking an in-flow sizer under the content", () => {
    const { container, getByText } = render(
      <SectionWrapper
        {...DEFAULT_PROPS}
        layout="full-width"
        backgroundType="image"
        backgroundImage="https://example.com/bg.jpg"
        backgroundImageWhole
      />,
    );
    const section = container.querySelector("section");
    expect(section?.className).toContain("grid");
    const sizer = container.querySelector("img[data-bg-sizer]");
    expect(sizer?.getAttribute("src")).toContain("https://example.com/bg.jpg");
    expect(sizer?.className).toContain("invisible");
    expect(sizer?.closest("picture")?.className).toContain("[grid-area:1/1]");
    const content = getByText("Hello World").closest(".relative.z-\\[2\\]");
    expect(content?.className).toContain("[grid-area:1/1] self-end");
  });

  it("does not add a sizer without the whole-image option, nor for a non-image background", () => {
    const off = render(
      <SectionWrapper {...DEFAULT_PROPS} layout="full-width" backgroundType="image" backgroundImage="https://example.com/bg.jpg" />,
    );
    expect(off.container.querySelector("img[data-bg-sizer]")).toBeNull();
    expect(off.container.querySelector("section")?.className).not.toMatch(/\bgrid\b/);
    const solid = render(
      <SectionWrapper {...DEFAULT_PROPS} layout="full-width" backgroundType="solid" backgroundColor="#000" backgroundImageWhole />,
    );
    expect(solid.container.querySelector("img[data-bg-sizer]")).toBeNull();
  });

  it("renders a single cover <img> when backgroundImageMobile is unset", () => {
    const { container } = render(
      <SectionWrapper
        {...DEFAULT_PROPS}
        backgroundType="image"
        backgroundImage="https://example.com/desktop.jpg"
      />,
    );
    expect(container.querySelectorAll("img")).toHaveLength(1);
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

  it("pins the full-width edit button in a sticky rail just below the navbar offset", () => {
    // A tall sticky navbar used to cover the top-right Edit button of any section
    // scrolled under it. In full-width layout the button rides in a zero-height
    // sticky rail offset by the navbar's published height (--nav-offset).
    const { container, getByRole } = render(
      <SectionWrapper
        {...DEFAULT_PROPS}
        layout="full-width"
        isPreview={true}
        onEditSection={vi.fn()}
      />,
    );
    const rail = container.querySelector("[data-section-edit-rail]");
    expect(rail).not.toBeNull();
    expect(rail?.className).toContain("sticky");
    expect(rail?.className).toContain("top-[var(--nav-offset,4rem)]");
    expect(rail?.className).toContain("h-0");
    expect(rail?.contains(getByRole("button", { name: "Edit section" }))).toBe(true);
  });

  it("keeps the plain absolute edit button inside overflow-hidden card boxes", () => {
    // Sticky needs a scrolling ancestor; the card box clips with overflow-hidden,
    // so the rail would never move there and the original placement is kept.
    for (const layout of ["card", "card-half"] as const) {
      const { container, getByRole, unmount } = render(
        <SectionWrapper
          {...DEFAULT_PROPS}
          layout={layout}
          isPreview={true}
          onEditSection={vi.fn()}
        />,
      );
      expect(container.querySelector("[data-section-edit-rail]")).toBeNull();
      expect(getByRole("button", { name: "Edit section" }).className).toContain("absolute");
      unmount();
    }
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
  // The card box always sets border-radius inline, so it is selectable whether or
  // not the backdrop-blur chrome is present (transparent cards drop the blur).
  const cardBox = (container: HTMLElement) =>
    container.querySelector('[style*="border-radius"]');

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

  it("transparent card fill keeps the border but removes the blur + shadow/glow effect", () => {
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
    // The frost is dropped so the see-through fill does not blur what shows behind.
    expect(box?.className).not.toContain("backdrop-blur-sm");
  });

  it("cardHideBorder makes the card transparent: no border, no effect, no blur (keeps fill)", () => {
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
    // The frost is dropped too; only the fill is kept.
    expect(box?.className).not.toContain("backdrop-blur-sm");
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

  // H3 regression: cardBgMediaEl was only wired into the card-GRID branch, so
  // an image card-background silently didn't render on the DEFAULT non-grid
  // "card" layout (DEFAULT_SECTION_LAYOUT). Assert the background <img> shows
  // up there too.
  it("renders the card-background image on the default (non-grid) card layout", () => {
    const { container } = render(
      <SectionWrapper
        {...DEFAULT_PROPS}
        layout="card"
        cardBackgroundType="image"
        cardBackgroundImage="https://example.com/card-bg.jpg"
        cardBackgroundImageFocal={{ x: 0.3, y: 0.7 }}
      />,
    );
    const img = container.querySelector("img");
    expect(img?.getAttribute("src")).toContain("https://example.com/card-bg.jpg");
    expect(img?.style.objectPosition).toBe("30% 70%");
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

  it("draws an SVG divider INSIDE the section band, after the padded content", () => {
    const { container } = render(
      <SectionWrapper {...DEFAULT_PROPS} layout="full-width" dividerType="curve" spacingToNext="minimal" />,
    );
    const section = container.querySelector("section");
    const svg = container.querySelector("svg");
    // Inside the <section>, so its see-through areas show the section background —
    // not a separate page-coloured strip after it that "minimal" can't remove.
    expect(section?.contains(svg)).toBe(true);
    expect(section?.nextElementSibling).toBeNull();
    // The bottom padding sits on the inner container, above the divider, so the
    // shape is flush with the band's bottom edge.
    expect(section?.className).not.toMatch(/\bpb-/);
    expect(section?.firstElementChild?.className).toContain("pb-0");
  });

  it("keeps zero-height glow/shadow dividers after the section (they straddle the seam)", () => {
    const { container } = render(
      <SectionWrapper {...DEFAULT_PROPS} layout="full-width" dividerType="glow" />,
    );
    const section = container.querySelector("section");
    expect(section?.nextElementSibling).not.toBeNull();
    expect(section?.contains(section.nextElementSibling)).toBe(false);
  });
});

describe("SectionWrapper — vertical padding", () => {
  it("puts the top padding on the section and the bottom padding on the inner container", () => {
    const { container } = render(<SectionWrapper {...DEFAULT_PROPS} layout="full-width" />);
    const section = container.querySelector("section");
    expect(section?.className).toContain("pt-8 sm:pt-12 md:pt-16");
    expect(section?.firstElementChild?.className).toContain("pb-8 sm:pb-12 md:pb-16");
  });

  it("uses the compact top inset for a first boxed block under the navbar", () => {
    const { container } = render(<SectionWrapper {...DEFAULT_PROPS} layout="card" compactTop />);
    expect(container.querySelector("section")?.className).toContain("pt-4 sm:pt-6 md:pt-8");
  });

  it("adds no padding or side inset to a self-padded (hero) band", () => {
    const { container } = render(
      <SectionWrapper {...DEFAULT_PROPS} layout="full-width" fullWidthInset="large" selfPadded />,
    );
    const section = container.querySelector("section");
    const inner = section?.firstElementChild;
    expect(section?.className).toContain("pt-0");
    expect(inner?.className).toContain("pb-0");
    expect(inner?.className).not.toMatch(/\bpx-/);
  });

  it("still honours an explicit large gap on a self-padded band", () => {
    const { container } = render(
      <SectionWrapper {...DEFAULT_PROPS} layout="full-width" spacingToNext="large" selfPadded />,
    );
    expect(container.querySelector("section")?.firstElementChild?.className).toContain(
      "pb-16 sm:pb-24 md:pb-28",
    );
  });
});

describe("SectionWrapper — card-background video sizing", () => {
  const VIDEO = "https://cdn.example.com/trailer.mp4";

  it("a grid video card gets a sizer at the clip's aspect ratio so it never collapses to a strip", () => {
    const { container } = render(
      <SectionWrapper
        {...DEFAULT_PROPS}
        layout="card-quarter"
        cardBackgroundType="video"
        cardBackgroundVideo={VIDEO}
      >
        <p> </p>
      </SectionWrapper>,
    );
    const sizer = container.querySelector<HTMLElement>("[data-card-video-sizer]");
    expect(sizer).not.toBeNull();
    expect(sizer!.parentElement!.className).toContain("grid");
    // 16:9 until the video's metadata says otherwise
    expect(Number(sizer!.style.aspectRatio)).toBeCloseTo(16 / 9);

    const video = container.querySelector("video")!;
    Object.defineProperty(video, "videoWidth", { value: 900 });
    Object.defineProperty(video, "videoHeight", { value: 1090 });
    fireEvent.loadedMetadata(video);
    expect(Number(sizer!.style.aspectRatio)).toBeCloseTo(900 / 1090);
  });

  it("single cards and non-video grid cards keep their content-driven height", () => {
    const single = render(
      <SectionWrapper {...DEFAULT_PROPS} cardBackgroundType="video" cardBackgroundVideo={VIDEO} />,
    );
    expect(single.container.querySelector("[data-card-video-sizer]")).toBeNull();
    const plain = render(<SectionWrapper {...DEFAULT_PROPS} layout="card-quarter" />);
    expect(plain.container.querySelector("[data-card-video-sizer]")).toBeNull();
  });
});
