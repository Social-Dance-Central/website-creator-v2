import { describe, it, expect } from "vitest";
import { buildThemeVars } from "@/lib/public/theme-vars";
import { useEffectiveColors } from "@/hooks/public/use-effective-colors";
import { toCSS } from "@/lib/colors";
import type { Page } from "@/types";

// useEffectiveColors is a pure function (no React hooks) despite the `use` prefix,
// so calling it at module top level is safe — the rules-of-hooks rule is a false positive here.
// eslint-disable-next-line react-hooks/rules-of-hooks
const colors = useEffectiveColors({
  color_primary: "#111111",
  color_background: "#222222",
  color_text: "#333333",
  color_card: "#444444",
  color_border: "#555555",
  color_glow: "#666666",
  color_link: "#777777",
  color_button_text: "#888888",
} as Partial<Page>);

const vars = buildThemeVars(colors, {
  borderRadius: "12px",
  shadow: "0 1px 2px rgba(0,0,0,0.1)",
  fontHeading: "Inter",
}) as Record<string, string>;

describe("buildThemeVars", () => {
  it("emits the keys the three renderers had diverged on", () => {
    // SectionPage was missing --ring; SectionPagePreview was missing
    // --shadow-card-custom and --border-radius-card. All renderers now share
    // this builder, so these are always present everywhere.
    expect(vars["--ring"]).toBe(toCSS(colors.primary));
    expect(vars["--shadow-card-custom"]).toBe("0 1px 2px rgba(0,0,0,0.1)");
    expect(vars["--border-radius-card"]).toBe("12px");
  });

  it("maps shadcn foreground vars to the button-text color", () => {
    expect(vars["--primary-foreground"]).toBe(toCSS(colors.buttonText));
    expect(vars["--secondary-foreground"]).toBe(toCSS(colors.buttonText));
    expect(vars["--accent-foreground"]).toBe(toCSS(colors.buttonText));
  });

  it("exposes --gradient-end so unset section gradients fall back to the theme", () => {
    expect(vars["--gradient-end"]).toBe(toCSS(colors.gradientEnd));
  });

  it("maps the non-1:1 shadcn vars (muted←cardBg, card-foreground←text, input←border)", () => {
    expect(vars["--muted"]).toBe(toCSS(colors.cardBg));
    expect(vars["--card-foreground"]).toBe(toCSS(colors.text));
    expect(vars["--input"]).toBe(toCSS(colors.border));
  });

  it("wraps the heading font in quotes", () => {
    expect(vars["--font-heading"]).toBe("'Inter'");
  });

  it("emits exactly the expected variable set (snapshot guard)", () => {
    expect(Object.keys(vars).sort()).toEqual(
      [
        "--background", "--foreground", "--card", "--card-foreground",
        "--heading-color", "--text-color", "--border-color", "--card-text-color",
        "--surface-color", "--nav-color", "--nav-text-color",
        "--nav-hover-color", "--nav-cta-color", "--nav-cta-text-color", "--nav-progress-color",
        "--primary",
        "--primary-foreground", "--muted", "--muted-foreground", "--secondary",
        "--secondary-foreground", "--accent", "--accent-foreground", "--gradient-end", "--border",
        "--input", "--ring", "--glow-color", "--border-radius-card",
        "--shadow-card-custom", "--primary-color", "--link-color", "--font-heading",
        // Not a variable: the native-picker scheme (see the color-scheme tests below).
        "colorScheme",
      ].sort(),
    );
  });
});

// Regression (rolerotationacademymadrid.com/brrave ticket form): a native <select>'s
// open list rendered light over the dark site. macOS and phones ignore `option`
// colours and only follow `color-scheme`.
describe("buildThemeVars — color-scheme for native pickers", () => {
  const scheme = (background: string) =>
    (buildThemeVars(
      // eslint-disable-next-line react-hooks/rules-of-hooks
      useEffectiveColors({ color_background: background } as Partial<Page>),
      { borderRadius: "12px", shadow: "none", fontHeading: "Inter" },
    ) as Record<string, string>).colorScheme;

  it("is dark on a dark page background", () => {
    expect(scheme("#16060b")).toBe("dark");
    expect(vars.colorScheme).toBe("dark"); // #222222 above
  });

  it("is light on a light page background", () => {
    expect(scheme("#ffffff")).toBe("light");
    expect(scheme("#f5f1ee")).toBe("light");
  });
});
