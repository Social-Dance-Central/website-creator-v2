import { describe, it, expect } from "vitest";
import { cloneElement, type ReactElement, type ComponentType } from "react";
import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import PricingSectionImpl from "../PricingSection";
import { PublicLanguageProvider } from "@/components/public/PublicLanguageContext";
import type { EffectiveColors, StyleSettings } from "@/types";
import { toPricingTiers } from "@/lib/public/section-items";

// Minimal fixtures — PricingSection now builds its style helpers via
// usePublicStyles(styleSettings, colors), so both are required props. Injected
// into each rendered element so the existing call sites stay unchanged.
const EFFECTIVE_COLORS = {
  accent: "#f59e0b",
  primary: "#3b82f6",
  gradientEnd: "#8b5cf6",
  buttonText: "#ffffff",
} as unknown as EffectiveColors;

const STYLE_SETTINGS = {
  gradientDirection: "diagonal",
  buttonStyle: "solid",
} as unknown as StyleSettings;

const STYLE_PROPS = { styleSettings: STYLE_SETTINGS, effectiveColors: EFFECTIVE_COLORS };

// `styleSettings` / `effectiveColors` are required on the real component, but the
// tests inject them centrally via withStyle() (cloneElement) so individual call
// sites stay clean. Alias to a permissive component type so those props needn't
// be repeated on every literal; runtime still receives them.
const PricingSection = PricingSectionImpl as unknown as ComponentType<Record<string, unknown>>;

function withStyle(ui: ReactElement<Record<string, unknown>>) {
  // cloneElement's props win only for the injected keys; tiers/columns on `ui`
  // are preserved (no key overlap). `tiers` are written here as RAW stored tiers,
  // so they go through the same boundary normalizer SectionRenderer applies
  // (toPricingTiers) before reaching the component.
  const raw = (ui.props as { tiers?: unknown[] }).tiers;
  return cloneElement(ui, raw ? { ...STYLE_PROPS, tiers: toPricingTiers(raw) } : STYLE_PROPS);
}

function wrap(ui: ReactElement<Record<string, unknown>>) {
  return render(<MemoryRouter>{withStyle(ui)}</MemoryRouter>);
}

function wrapLang(ui: ReactElement<Record<string, unknown>>, lang: string) {
  return render(
    <MemoryRouter>
      <PublicLanguageProvider value={lang}>{withStyle(ui)}</PublicLanguageProvider>
    </MemoryRouter>,
  );
}

// ---------------------------------------------------------------------------
// Effect cohesion: the tier CTA honors the global button animation (glow)
// ---------------------------------------------------------------------------
describe("PricingSection — button effect cohesion", () => {
  it("applies the CTA animation class to the tier button when configured", () => {
    const animatedSettings = {
      gradientDirection: "diagonal",
      buttonStyle: "solid",
      animationStyle: "enabled",
      animationSpeed: "normal",
      buttonAnimationType: "pulse-glow",
      buttonAnimationDefault: true,
    } as unknown as StyleSettings;
    const { getByRole } = render(
      <MemoryRouter>
        <PricingSection
          tiers={toPricingTiers([{ name: "Pro", ctaLabel: "Go", ctaTarget: "https://x.com" }])}
          styleSettings={animatedSettings}
          effectiveColors={EFFECTIVE_COLORS}
        />
      </MemoryRouter>,
    );
    expect(getByRole("link", { name: /Go/i }).className).toContain("animate-pulse-glow");
  });
});

// ---------------------------------------------------------------------------
// Empty state
// ---------------------------------------------------------------------------
describe("PricingSection — empty state", () => {
  it("renders a placeholder when no tiers are provided", () => {
    const { getByText } = wrap(<PricingSection />);
    expect(getByText("No pricing tiers added yet")).toBeTruthy();
  });

  it("renders a placeholder when tiers is an empty array", () => {
    const { getByText } = wrap(<PricingSection tiers={[]} />);
    expect(getByText("No pricing tiers added yet")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// Single tier layout
// ---------------------------------------------------------------------------
describe("PricingSection — single tier", () => {
  const tier = { name: "Starter", price: 9, currency: "$", period: "month", features: ["Feature A"], ctaLabel: "Buy Now" };

  it("renders the tier name", () => {
    const { getByText } = wrap(<PricingSection tiers={[tier]} />);
    expect(getByText("Starter")).toBeTruthy();
  });

  it("renders the price with currency symbol", () => {
    const { getByText } = wrap(<PricingSection tiers={[tier]} />);
    expect(getByText("$9")).toBeTruthy();
  });

  it("renders /month period label", () => {
    const { getByText } = wrap(<PricingSection tiers={[tier]} />);
    expect(getByText("/month")).toBeTruthy();
  });

  it("renders the CTA button label", () => {
    const { getByText } = wrap(<PricingSection tiers={[tier]} />);
    expect(getByText("Buy Now")).toBeTruthy();
  });

  it("renders the feature list item", () => {
    const { getByText } = wrap(<PricingSection tiers={[tier]} />);
    expect(getByText("Feature A")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// Period labels
// ---------------------------------------------------------------------------
describe("PricingSection — period labels", () => {
  it("renders /year for period=year", () => {
    const { getByText } = wrap(<PricingSection tiers={[{ period: "year", price: 99 }]} />);
    expect(getByText("/year")).toBeTruthy();
  });

  it("renders /event for period=event", () => {
    const { getByText } = wrap(<PricingSection tiers={[{ period: "event", price: 25 }]} />);
    expect(getByText("/event")).toBeTruthy();
  });

  it("renders no period label for an unrecognised period", () => {
    const { queryByText } = wrap(<PricingSection tiers={[{ period: "once", price: 5 }]} />);
    expect(queryByText("/once")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Highlighted tier
// ---------------------------------------------------------------------------
describe("PricingSection — highlighted tier", () => {
  it("renders the 'Most Popular' badge for a highlighted tier", () => {
    const { getByText } = wrap(
      <PricingSection tiers={[{ name: "Pro", highlighted: true, features: [] }]} />,
    );
    expect(getByText("Most Popular")).toBeTruthy();
  });

  it("does NOT render the 'Most Popular' badge for a non-highlighted tier", () => {
    const { queryByText } = wrap(
      <PricingSection tiers={[{ name: "Basic", highlighted: false }]} />,
    );
    expect(queryByText("Most Popular")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Language-aware UI strings (badge + period label)
// ---------------------------------------------------------------------------
describe("PricingSection — translated UI strings", () => {
  it("renders the badge in the page language", () => {
    const { getByText, queryByText } = wrapLang(
      <PricingSection tiers={[{ name: "Pro", highlighted: true, features: [] }]} />,
      "es",
    );
    expect(getByText("Más popular")).toBeTruthy();
    expect(queryByText("Most Popular")).toBeNull();
  });

  it("renders the period label in the page language", () => {
    const { getByText } = wrapLang(
      <PricingSection tiers={[{ name: "Pro", price: 9, period: "month" }]} />,
      "es",
    );
    expect(getByText("/mes")).toBeTruthy();
  });

  it("falls back to English with no provider", () => {
    const { getByText } = wrap(
      <PricingSection tiers={[{ name: "Pro", price: 9, period: "month", highlighted: true }]} />,
    );
    expect(getByText("Most Popular")).toBeTruthy();
    expect(getByText("/month")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// Multiple tiers
// ---------------------------------------------------------------------------
describe("PricingSection — multiple tiers", () => {
  it("renders all tier names when two tiers are provided", () => {
    const tiers = [
      { name: "Free", price: 0, features: [] },
      { name: "Pro", price: 29, features: [] },
    ];
    const { getByText } = wrap(<PricingSection tiers={tiers} />);
    expect(getByText("Free")).toBeTruthy();
    expect(getByText("Pro")).toBeTruthy();
  });

  it("renders three tiers without crashing", () => {
    const tiers = [
      { name: "Basic", price: 0 },
      { name: "Plus", price: 9 },
      { name: "Enterprise", price: 99 },
    ];
    const { queryAllByRole } = wrap(<PricingSection tiers={tiers} />);
    // Each tier has a CTA (link when ctaTarget is set, button otherwise);
    // queryAllByRole returns [] instead of throwing when a role is absent.
    expect(queryAllByRole("link").length + queryAllByRole("button").length).toBeGreaterThanOrEqual(3);
  });
});

// ---------------------------------------------------------------------------
// Configurable columns per row
// ---------------------------------------------------------------------------
describe("PricingSection — columns per row", () => {
  const fourTiers = [
    { name: "A", price: 0 },
    { name: "B", price: 9 },
    { name: "C", price: 29 },
    { name: "D", price: 99 },
  ];

  function gridClasses(container: HTMLElement): string {
    // The outermost grid wrapper carries the responsive column classes.
    return (container.querySelector("div.grid") as HTMLElement).className;
  }

  it("defaults to 3 columns for 3+ tiers when columns is unset", () => {
    const { container } = wrap(<PricingSection tiers={fourTiers} />);
    expect(gridClasses(container)).toContain("lg:grid-cols-3");
    expect(gridClasses(container)).not.toContain("lg:grid-cols-4");
  });

  it("renders 4 columns when columns={4} and there are 4 tiers", () => {
    const { container } = wrap(<PricingSection tiers={fourTiers} columns={4} />);
    expect(gridClasses(container)).toContain("lg:grid-cols-4");
  });

  it("renders 2 columns when columns={2}", () => {
    const { container } = wrap(<PricingSection tiers={fourTiers} columns={2} />);
    expect(gridClasses(container)).toContain("md:grid-cols-2");
    expect(gridClasses(container)).not.toContain("lg:grid-cols-3");
    expect(gridClasses(container)).not.toContain("lg:grid-cols-4");
  });

  it("clamps effective columns to the tier count (columns={4}, 2 tiers -> 2-up)", () => {
    const { container } = wrap(
      <PricingSection tiers={[{ name: "A" }, { name: "B" }]} columns={4} />,
    );
    expect(gridClasses(container)).toContain("md:grid-cols-2");
    expect(gridClasses(container)).not.toContain("lg:grid-cols-4");
  });
});

// ---------------------------------------------------------------------------
// Default CTA label fallback
// ---------------------------------------------------------------------------
describe("PricingSection — default CTA label", () => {
  it("falls back to 'Get Started' when no ctaLabel is provided", () => {
    const { getByText } = wrap(<PricingSection tiers={[{ name: "Basic" }]} />);
    expect(getByText("Get Started")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// Non-object tier entries are silently dropped
// ---------------------------------------------------------------------------
describe("PricingSection — invalid tier entries", () => {
  it("ignores null entries in the tiers array", () => {
    // null becomes {} → still renders (empty tier), does not throw
    const { container } = wrap(<PricingSection tiers={[null, { name: "Solo" }]} />);
    expect(container.firstChild).not.toBeNull();
  });
});

// ---------------------------------------------------------------------------
// CTA anchor rendered for tier with ctaTarget
// ---------------------------------------------------------------------------
describe("PricingSection — CTA with target", () => {
  it("renders a link for a tier with ctaTarget set", () => {
    const { getAllByRole } = wrap(
      <PricingSection
        tiers={[{ name: "Basic", ctaLabel: "Sign Up", ctaTarget: "https://example.com", features: [] }]}
      />,
    );
    const links = getAllByRole("link");
    expect(links.length).toBeGreaterThan(0);
  });

  it("resolves a whatsapp ctaType to a wa.me link (no longer hardcoded to url)", () => {
    const { getByRole } = wrap(
      <PricingSection
        tiers={[{ name: "Basic", ctaLabel: "Chat", ctaType: "whatsapp", ctaTarget: "+15551234567" }]}
      />,
    );
    expect(getByRole("link", { name: /Chat/i }).getAttribute("href")).toContain("wa.me");
  });
});

// ---------------------------------------------------------------------------
// Per-tier style (coexists with the highlighted look)
// ---------------------------------------------------------------------------
describe("PricingSection — per-tier button style", () => {
  it("applies an explicit gradient style to the tier button", () => {
    const { getByRole } = wrap(
      <PricingSection
        tiers={[{ name: "Pro", ctaLabel: "Go", ctaTarget: "https://x.com", ctaStyle: "gradient" }]}
      />,
    );
    // gradient style resolves to a linear-gradient background via getButtonStyle.
    expect(getByRole("link", { name: /Go/i }).getAttribute("style")).toMatch(/gradient/);
  });

  it("keeps the featured contrast look when a highlighted tier has no explicit style", () => {
    const { getByRole } = wrap(
      <PricingSection
        tiers={[{ name: "Pro", ctaLabel: "Go", ctaTarget: "https://x.com", highlighted: true }]}
      />,
    );
    // Unset style + highlighted → implicit secondary variant + contrast class.
    expect(getByRole("link", { name: /Go/i }).className).toContain("bg-background");
  });

  it("an explicit style on a highlighted tier drops the implicit contrast class", () => {
    const { getByRole } = wrap(
      <PricingSection
        tiers={[
          { name: "Pro", ctaLabel: "Go", ctaTarget: "https://x.com", highlighted: true, ctaStyle: "outline" },
        ]}
      />,
    );
    expect(getByRole("link", { name: /Go/i }).className).not.toContain("bg-background");
  });
});
