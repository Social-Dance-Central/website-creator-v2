import { describe, it, expect, vi, beforeAll } from "vitest";
import { render, act, waitFor } from "@testing-library/react";
import { SectionRenderer } from "@/components/public/sections/SectionRenderer";
import { SECTION_TYPE } from "@/constants/section-types";
import { parseSection } from "@/schemas/section";
import type { Section, EffectiveColors, StyleSettings, Page } from "@/types";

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

const EFFECTIVE_COLORS = {
  logo: "", banner: "", heroImage: "",
  primary: "#3b82f6", secondary: "#6366f1", accent: "#f59e0b",
  background: "#0f172a", surface: "#1e293b", text: "#f8fafc", heading: "#ffffff",
  secondaryText: "#94a3b8", border: "#334155", cardBg: "#1e293b", cardText: "#f8fafc",
  glow: "#3b82f6", navBg: "#0f172a", navText: "#ffffff", footerBg: "#0f172a",
  footerText: "#94a3b8", heroOverlay: "rgba(0,0,0,0.5)", ctaText: "#ffffff",
  gradientEnd: "#8b5cf6", buttonText: "#ffffff",
} as unknown as EffectiveColors;

const STYLE_SETTINGS = {
  animationStyle: "none", animationSpeed: "normal", ctaAnimationType: "none",
  floatingCtaAnimationType: "none", bottomCtaAnimationType: "none", sectionAnimationType: "none",
  cardBorderRadius: "md", cardShadowIntensity: "normal", gradientDirection: "to-br",
  buttonStyle: "solid", fontHeading: "Inter", fontBody: "Inter",
} as unknown as StyleSettings;

const PAGE = { id: "page-1", title: "Homepage Title", sections: [] } as unknown as Page;

function heroSection(content: Record<string, unknown>, extra: Partial<Section> = {}): Section {
  return {
    id: "hero-1",
    type: SECTION_TYPE.HERO,
    label: "Hero",
    show: true,
    layout: "full-width",
    content,
    ...extra,
  } as unknown as Section;
}

async function renderHero(content: Record<string, unknown>, extra: Partial<Section> = {}, page: Page = PAGE) {
  let result!: ReturnType<typeof render>;
  await act(async () => {
    result = render(
      <SectionRenderer
        section={heroSection(content, extra)}
        effectiveColors={EFFECTIVE_COLORS}
        styleSettings={STYLE_SETTINGS}
        page={page}
      />,
    );
  });
  // Wait for the lazy-loaded HeroBlockSection to resolve through Suspense.
  // Generous timeout: the hero render is heavy and the lazy chunk can be slow
  // to resolve under full-suite parallel load.
  await waitFor(
    () => {
      expect(result.container.querySelector("h1, h2, h3")).not.toBeNull();
    },
    { timeout: 5000 },
  );
  return result;
}

describe("HeroBlockSection — SEO heading level", () => {
  it("renders the hero title as <h2> by default and never an <h1>", async () => {
    const { container } = await renderHero({ title: "Section Hero", hero_layout: "centered" });
    expect(container.querySelector("h1")).toBeNull();
    const h2 = container.querySelector("h2");
    expect(h2?.textContent).toContain("Section Hero");
  });

  it("honors the section's title_heading_level (h3)", async () => {
    const { container } = await renderHero(
      { title: "Deep Hero", hero_layout: "centered" },
      { title_heading_level: "h3" },
    );
    expect(container.querySelector("h1")).toBeNull();
    expect(container.querySelector("h3")?.textContent).toContain("Deep Hero");
  });

  it("does not render the scroll-to-next chevron mid-page", async () => {
    const { queryByLabelText } = await renderHero({ title: "No Chevron", hero_layout: "centered" });
    expect(queryByLabelText("Scroll to next section")).toBeNull();
  });

  it("shows the main logo, never the home-page-only hero logo", async () => {
    let result!: ReturnType<typeof render>;
    await act(async () => {
      result = render(
        <SectionRenderer
          section={heroSection({ title: "With logo", hero_layout: "centered", show_hero_logo: true })}
          effectiveColors={EFFECTIVE_COLORS}
          styleSettings={STYLE_SETTINGS}
          page={{ ...PAGE, logo: "https://cdn.test/main-logo.png", hero_logo: "https://cdn.test/home-logo.png" } as Page}
        />,
      );
    });
    await waitFor(() => { expect(result.container.querySelector("h2")).not.toBeNull(); }, { timeout: 5000 });
    const srcs = [...result.container.querySelectorAll("img")].map((i) => i.getAttribute("src") ?? "");
    expect(srcs.some((s) => s.includes("main-logo"))).toBe(true);
    expect(srcs.some((s) => s.includes("home-logo"))).toBe(false);
  });

  it("does not leak the homepage title (independent content)", async () => {
    const { container } = await renderHero({ title: "Independent", hero_layout: "centered" });
    expect(container.textContent).not.toContain("Homepage Title");
  });

  it("renders no hero background image (the section background is used instead)", async () => {
    const { container } = await renderHero({ title: "No BG", hero_layout: "centered" });
    // HeroBackground (image/gradient) is suppressed, so nothing paints a
    // background-image over the section's own SectionWrapper background.
    expect(container.querySelector('[style*="background-image"]')).toBeNull();
  });

  it("renders no bottom-shadow divider (it would fade to the wrong background)", async () => {
    // Even when the content requests a shadow, the hero section suppresses its
    // own divider — the section's own divider controls handle transitions.
    const { container } = await renderHero({
      title: "No Shadow",
      hero_layout: "centered",
      hero_shadow_enabled: true,
    });
    expect(container.querySelector('[style*="linear-gradient(to top"]')).toBeNull();
  });

  it("keeps its title/tagline drop shadow when the main hero's Text shadow is off", async () => {
    const page = { ...PAGE, hero_text_shadow: false } as Page;
    const { container } = await renderHero({ title: "Block", tagline: "Block tagline", hero_layout: "centered" }, {}, page);
    expect(container.querySelector(".drop-shadow-lg")).not.toBeNull();
    expect(container.querySelector(".drop-shadow-md")).not.toBeNull();
  });
});

describe("HeroBlockSection — up to 4 CTA buttons", () => {
  it("renders all four CTAs as anchors with their targets", async () => {
    const { getByText } = await renderHero({
      title: "Four Buttons",
      hero_layout: "centered",
      show_hero_buttons: true,
      main_cta_label: "One",
      main_cta_type: "url",
      main_cta_target: "https://one.example",
      secondary_cta_label: "Two",
      secondary_cta_type: "url",
      secondary_cta_target: "https://two.example",
      cta3_label: "Three",
      cta3_type: "url",
      cta3_target: "https://three.example",
      cta4_label: "Four",
      cta4_type: "url",
      cta4_target: "https://four.example",
    });
    const cases: Array<[string, string]> = [
      ["One", "https://one.example"],
      ["Two", "https://two.example"],
      ["Three", "https://three.example"],
      ["Four", "https://four.example"],
    ];
    for (const [label, href] of cases) {
      const anchor = getByText(label).closest("a");
      expect(anchor).not.toBeNull();
      expect(anchor?.getAttribute("href")).toBe(href);
    }
  });

  it("hides all hero buttons when show_hero_buttons is false", async () => {
    const { queryByText } = await renderHero({
      title: "Hidden Buttons",
      hero_layout: "centered",
      show_hero_buttons: false,
      main_cta_label: "One",
      main_cta_type: "url",
      main_cta_target: "https://one.example",
      cta3_label: "Three",
      cta3_type: "url",
      cta3_target: "https://three.example",
    });
    expect(queryByText("One")).toBeNull();
    expect(queryByText("Three")).toBeNull();
  });
});

describe("hero section schema", () => {
  it("round-trips a hero section through parseSection", () => {
    const raw = {
      id: "hero-9",
      type: "hero",
      label: "Hero",
      show: true,
      sort_order: 0,
      layout: "full-width",
      content: {
        title: "Round Trip",
        tagline: "<p>Sub</p>",
        hero_layout: "split",
        hero_height: "large",
        main_cta_label: "Go",
        main_cta_type: "url",
        main_cta_target: "https://example.com",
      },
    };
    const parsed = parseSection(raw);
    expect(parsed.type).toBe("hero");
    expect((parsed.content as Record<string, unknown>).title).toBe("Round Trip");
    expect((parsed.content as Record<string, unknown>).hero_layout).toBe("split");
  });
});

describe("HeroBlockSection — symmetric vertical padding", () => {
  it.each(["centered", "left", "right", "split", "stacked", "minimal"])(
    "pads the %s layout equally top and bottom so content is centred in its band",
    async (hero_layout) => {
      const { container } = await renderHero({ title: "T", hero_layout });
      const band = container.querySelector("section");
      expect(band?.className).toContain("pt-16");
      expect(band?.className).toContain("pb-16");
    },
  );

  it("reserves extra bottom room for the scroll indicator", async () => {
    const { container } = await renderHero({ title: "T", show_hero_scroll_indicator: true });
    expect(container.querySelector("section")?.className).toContain("pb-24");
  });
});
