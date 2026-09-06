import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import ButtonSection from "../ButtonSection";
import type { EffectiveColors, StyleSettings } from "@/types";

// Minimal fixtures — ButtonSection now builds its style helpers via
// usePublicStyles(styleSettings, colors), so both are required props.
const EFFECTIVE_COLORS = {
  accent: "#f59e0b",
  primary: "#3b82f6",
  gradientEnd: "#8b5cf6",
  buttonText: "#ffffff",
} as unknown as EffectiveColors;

const STYLE_SETTINGS = {
  animationStyle: "none",
  animationSpeed: "normal",
  ctaAnimationType: "none",
  floatingCtaAnimationType: "none",
  bottomCtaAnimationType: "none",
  sectionAnimationType: "none",
  cardBorderRadius: "md",
  cardShadowIntensity: "normal",
  gradientDirection: "diagonal",
  buttonStyle: "solid",
  fontHeading: "Inter",
  fontBody: "Inter",
} as unknown as StyleSettings;

function renderButton(props: Record<string, unknown> = {}) {
  return render(
    <ButtonSection
      styleSettings={STYLE_SETTINGS}
      effectiveColors={EFFECTIVE_COLORS}
      {...props}
    />,
  );
}

describe("ButtonSection — default render", () => {
  it("renders a button with the default label", () => {
    const { getByText } = renderButton();
    expect(getByText("Click Here")).toBeTruthy();
  });

  it("renders an anchor element when buttonTarget is provided", () => {
    const { container } = renderButton({ buttonType: "url", buttonTarget: "https://example.com" });
    const a = container.querySelector("a");
    expect(a).not.toBeNull();
    expect(a?.getAttribute("href")).toBe("https://example.com");
  });

  it("renders a plain button when buttonTarget is empty", () => {
    const { container } = renderButton({ buttonType: "url", buttonTarget: "" });
    const button = container.querySelector("button");
    expect(button).not.toBeNull();
  });
});

describe("ButtonSection — alignment", () => {
  it("applies center alignment class by default", () => {
    const { container } = renderButton();
    const wrapper = container.firstChild as HTMLElement;
    expect(wrapper.className).toContain("items-center");
  });

  it("applies left alignment class when buttonAlignment is left", () => {
    const { container } = renderButton({ buttonAlignment: "left" });
    const wrapper = container.firstChild as HTMLElement;
    expect(wrapper.className).toContain("items-start");
  });

  it("applies right alignment class when buttonAlignment is right", () => {
    const { container } = renderButton({ buttonAlignment: "right" });
    const wrapper = container.firstChild as HTMLElement;
    expect(wrapper.className).toContain("items-end");
  });

  it("defaults to center alignment for unknown alignment values", () => {
    const { container } = renderButton({ buttonAlignment: "unknown" });
    const wrapper = container.firstChild as HTMLElement;
    expect(wrapper.className).toContain("items-center");
  });
});

describe("ButtonSection — action types", () => {
  it("resolves a whatsapp target to a wa.me anchor", () => {
    const { container } = renderButton({ buttonType: "whatsapp", buttonTarget: "+5511999999999" });
    const a = container.querySelector("a");
    expect(a).not.toBeNull();
    expect(a?.getAttribute("href")).toContain("wa.me");
  });

  it("does NOT render an auto-icon (unified with the hero CTAs)", () => {
    const { container } = renderButton({ buttonType: "url", buttonTarget: "https://example.com" });
    // The old external-link / whatsapp / arrow-down icon is dropped.
    expect(container.querySelector("svg")).toBeNull();
  });
});

describe("ButtonSection — style variants (through base Button)", () => {
  it("uses the base Button secondary variant when buttonStyle is secondary", () => {
    const { container } = renderButton({ buttonTarget: "https://example.com", buttonStyle: "secondary" });
    const a = container.querySelector("a");
    // The secondary variant reads the chrome token, which falls back to the site
    // --secondary outside [data-editor] (i.e. on exported/public pages) — see index.css.
    expect(a?.className).toContain("bg-chrome-secondary");
  });

  it("uses the default variant for solid/outline/gradient styles", () => {
    const { container } = renderButton({ buttonTarget: "https://example.com", buttonStyle: "gradient" });
    const a = container.querySelector("a");
    // The default base variant carries bg-chrome-accent (→ site --primary via fallback
    // on public pages); the gradient look is applied via inline style, not a variant class.
    expect(a?.className).toContain("bg-chrome-accent");
  });
});

describe("ButtonSection — legacy value normalization", () => {
  it("renders a legacy buttonStyle=primary + buttonType=scroll button", () => {
    const { container } = renderButton({
      buttonStyle: "primary",
      buttonType: "scroll",
      buttonTarget: "section-abc",
    });
    const a = container.querySelector("a");
    expect(a).not.toBeNull();
    // scroll (legacy) → scroll-to-section → root-anchored in-page scroll link.
    expect(a?.getAttribute("href")).toContain("#section-");
    // primary (legacy) → solid → default base variant (bg-chrome-accent, which
    // falls back to the site --primary on public pages — see index.css).
    expect(a?.className).toContain("bg-chrome-accent");
  });
});

describe("ButtonSection — subtitle", () => {
  it("renders the subtitle when buttonSubtitle is provided", () => {
    const { getByText } = renderButton({ buttonSubtitle: "Get your ticket now!" });
    expect(getByText("Get your ticket now!")).toBeTruthy();
  });

  it("does not render a subtitle paragraph when buttonSubtitle is not provided", () => {
    const { container } = renderButton();
    const paras = container.querySelectorAll("p");
    expect(paras.length).toBe(0);
  });
});

describe("ButtonSection — custom label", () => {
  it("renders a custom button label", () => {
    const { getByText } = renderButton({ buttonLabel: "Buy Tickets" });
    expect(getByText("Buy Tickets")).toBeTruthy();
  });
});
