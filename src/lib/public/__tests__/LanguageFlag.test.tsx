import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { LanguageFlag } from "@/lib/public/LanguageFlag";
import type { Language } from "@/lib/public/languages";

const englishLang: Language = {
  code: "en",
  name: "English",
  nativeName: "English",
  flag: "🇬🇧",
};

const catalanLang: Language = {
  code: "ca",
  name: "Catalan",
  nativeName: "Català",
  flag: "🏴",
  flagImage: "/branding/flag-ca.png",
};

describe("LanguageFlag", () => {
  it("renders the globe emoji when language is undefined", () => {
    const { container } = render(<LanguageFlag language={undefined} />);
    expect(container.textContent).toBe("🌐");
  });

  it("renders a span with the flag emoji when language has no flagImage", () => {
    render(<LanguageFlag language={englishLang} />);
    const span = screen.getByText("🇬🇧");
    expect(span.tagName).toBe("SPAN");
  });

  it("applies className to the span when language has no flagImage", () => {
    render(<LanguageFlag language={englishLang} className="custom-class" />);
    const span = screen.getByText("🇬🇧");
    expect(span.classList.contains("custom-class")).toBe(true);
  });

  it("renders an img when language has a flagImage", () => {
    render(<LanguageFlag language={catalanLang} />);
    const img = screen.getByRole("img");
    expect(img).toBeDefined();
    expect(img.getAttribute("src")).toBe("/branding/flag-ca.png");
    expect(img.getAttribute("alt")).toBe("Catalan flag");
  });

  it("applies className to the img when language has a flagImage", () => {
    render(<LanguageFlag language={catalanLang} className="flag-img" />);
    const img = screen.getByRole("img");
    expect(img.className).toContain("flag-img");
  });

  it("renders the globe emoji span when language is undefined and className is provided", () => {
    render(<LanguageFlag language={undefined} className="globe-class" />);
    const span = screen.getByText("🌐");
    expect(span.classList.contains("globe-class")).toBe(true);
  });

  it("img has inline height and width style for sizing", () => {
    render(<LanguageFlag language={catalanLang} />);
    const img = screen.getByRole("img") as HTMLImageElement;
    expect(img.style.height).toBe("1em");
    expect(img.style.width).toBe("1em");
  });
});
