import { describe, it, expect } from "vitest";
import { MOBILE_MAX, responsiveBgMediaCss, blackOverlayGradient, sanitizeCssUrl } from "../responsive-image-css";

describe("responsiveBgMediaCss", () => {
  it("scopes the override to the selector inside a max-width media query", () => {
    const css = responsiveBgMediaCss("#hero-bg-image", "https://cdn.example/m.jpg");
    expect(css).toContain(`@media (max-width: ${MOBILE_MAX})`);
    expect(css).toContain("#hero-bg-image{");
    expect(css).toContain('url("https://cdn.example/m.jpg")');
    expect(css).toContain("!important");
  });

  it("stops below Tailwind md (767.98px, not 768px)", () => {
    expect(MOBILE_MAX).toBe("767.98px");
  });

  it("prepends the overlay gradient ahead of the image when provided", () => {
    const overlay = "linear-gradient(rgba(0, 0, 0, 0.5), rgba(0, 0, 0, 0.5))";
    const css = responsiveBgMediaCss("#section-abc", "https://cdn.example/m.jpg", overlay);
    expect(css).toContain(`background-image:${overlay}, url("https://cdn.example/m.jpg")`);
  });

  it("omits the overlay layer when none is provided", () => {
    const css = responsiveBgMediaCss("#section-abc", "https://cdn.example/m.jpg");
    expect(css).toContain('background-image:url("https://cdn.example/m.jpg")');
    expect(css).not.toContain("linear-gradient");
  });

  it("returns empty string (no background override) for a URL that could break out of the CSS", () => {
    expect(responsiveBgMediaCss("#section-abc", 'https://evil.test/x");}body{background:red}')).toBe("");
    expect(responsiveBgMediaCss("#section-abc", "https://evil.test/x);color:red")).toBe("");
  });
});

describe("sanitizeCssUrl", () => {
  it("passes through a normal URL unchanged", () => {
    expect(sanitizeCssUrl("https://cdn.example/m.jpg")).toBe("https://cdn.example/m.jpg");
  });

  it("rejects a URL containing CSS/HTML-breaking characters", () => {
    expect(sanitizeCssUrl('https://evil.test/x"')).toBeNull();
    expect(sanitizeCssUrl("https://evil.test/x)")).toBeNull();
    expect(sanitizeCssUrl("https://evil.test/x;color:red")).toBeNull();
    expect(sanitizeCssUrl("https://evil.test/x{color:red}")).toBeNull();
    expect(sanitizeCssUrl("https://evil.test/x'")).toBeNull();
  });
});

describe("blackOverlayGradient", () => {
  it("builds a black linear-gradient with the 0-100 opacity as a 0-1 alpha", () => {
    expect(blackOverlayGradient(40)).toBe(
      "linear-gradient(rgba(0, 0, 0, 0.4), rgba(0, 0, 0, 0.4))",
    );
    expect(blackOverlayGradient(0)).toBe(
      "linear-gradient(rgba(0, 0, 0, 0), rgba(0, 0, 0, 0))",
    );
  });
});
