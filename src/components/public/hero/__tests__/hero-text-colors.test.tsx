import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { HeroSection } from "@/components/public/hero/HeroSection";
import { useEffectiveColors } from "@/hooks/public/use-effective-colors";
import { appPageToDbWrites } from "@/lib/supabase/adapters";
import {
  rpcResponseToAppPage,
  type RpcFullPage,
} from "@shared/page-adapter";
import type { Page, StyleSettings } from "@/types";

/**
 * Verifies the per-hero text color overrides (hero_title_color / hero_tagline_color /
 * hero_info_color) actually reach the rendered DOM across layouts, and survive the
 * save→read adapter round-trip (both adapters whitelist fields, so a new field is a
 * silent no-op unless wired in both).
 */

const STYLE: StyleSettings = {
  animationStyle: "none",
  animationSpeed: "normal",
  ctaAnimationType: "none",
  floatingCtaAnimationType: "none",
  bottomCtaAnimationType: "none",
  sectionAnimationType: "none",
  cardBorderRadius: "md",
  cardShadowIntensity: "normal",
  gradientDirection: "to-br",
  buttonStyle: "solid",
  buttonAnimationType: "none",
  buttonAnimationDefault: false,
  fontHeading: "Inter",
  fontBody: "Inter",
};

function basePage(overrides: Partial<Page> = {}): Page {
  return {
    id: "p1",
    owner_id: "o1",
    title: "Hero Title",
    tagline: "Hero Tagline",
    location_text: "Test City",
    ...overrides,
  } as Page;
}

// Wrapper component so useEffectiveColors is called inside a React component
// (satisfies react-hooks/rules-of-hooks; the hook itself is a pure mapping).
function Harness({ page }: { page: Page }) {
  const effectiveColors = useEffectiveColors(page);
  return <HeroSection page={page} effectiveColors={effectiveColors} styleSettings={STYLE} />;
}

function renderHero(page: Page) {
  return render(<Harness page={page} />);
}

describe("hero text color overrides — render", () => {
  it("applies all three custom colors in the centered layout (title central path + inline tagline + shared info line)", () => {
    const page = basePage({
      hero_layout: "centered",
      hero_title_color: "#ff0000",
      hero_tagline_color: "#00ff00",
      hero_info_color: "#0000ff",
    });
    const { container, getByText } = renderHero(page);

    expect(container.querySelector("h1")).toHaveStyle({ color: "#ff0000" });
    expect(getByText("Hero Tagline")).toHaveStyle({ color: "#00ff00" });
    // The colored element is the outer flex wrapper (the only info node with a style attr).
    expect(getByText("Test City").closest("div[style]")).toHaveStyle({ color: "#0000ff" });
  });

  it("applies tagline + info colors via the HeroTextContent path (split layout)", () => {
    const page = basePage({
      hero_layout: "split",
      hero_title_color: "#112233",
      hero_tagline_color: "#445566",
      hero_info_color: "#778899",
    });
    const { container, getByText } = renderHero(page);

    expect(container.querySelector("h1")).toHaveStyle({ color: "#112233" });
    expect(getByText("Hero Tagline")).toHaveStyle({ color: "#445566" });
    expect(getByText("Test City").closest("div[style]")).toHaveStyle({ color: "#778899" });
  });

  it("falls back to the heading token for the title and leaves tagline/info uncolored when unset", () => {
    const page = basePage({ hero_layout: "centered", color_heading: "#abcdef" });
    const { container, getByText } = renderHero(page);

    // Title tracks the global heading color.
    expect(container.querySelector("h1")).toHaveStyle({ color: "#abcdef" });
    // Tagline keeps its default white class — no inline color override.
    expect(getByText("Hero Tagline").style.color).toBe("");
  });
});

describe("hero text color overrides — adapter round-trip", () => {
  it("survives appPageToDbWrites → rpcResponseToAppPage", () => {
    const page = basePage({
      hero_layout: "centered",
      hero_title_color: "#ff0000",
      hero_tagline_color: "#00ff00",
      hero_info_color: "#0000ff",
    });

    const writes = appPageToDbWrites(page);
    const heroContent = writes.page.hero_content as Record<string, unknown>;

    // Write side: the three fields are packed into hero_content jsonb.
    expect(heroContent["hero_title_color"]).toBe("#ff0000");
    expect(heroContent["hero_tagline_color"]).toBe("#00ff00");
    expect(heroContent["hero_info_color"]).toBe("#0000ff");

    // Read side: feed that hero_content back through the shared read adapter.
    const rpc: RpcFullPage = {
      page: {
        id: "p1",
        owner_id: "o1",
        slug: "s",
        status: "draft",
        default_locale: "en",
        hero_layout: "centered",
        hero_content: heroContent,
        nav_mode: "menu",
        nav_links: [],
        social_links: [],
        created_at: "2026-01-01",
        updated_at: "2026-01-01",
      },
      settings: null,
      sections: [],
      translations: [],
      blog_posts: [],
    };
    const readBack = rpcResponseToAppPage(rpc);

    expect(readBack["hero_title_color"]).toBe("#ff0000");
    expect(readBack["hero_tagline_color"]).toBe("#00ff00");
    expect(readBack["hero_info_color"]).toBe("#0000ff");
  });
});
