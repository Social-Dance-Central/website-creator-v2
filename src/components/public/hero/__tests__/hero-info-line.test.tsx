import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { HeroInfoLine } from "@/components/public/hero/HeroInfoLine";
import { PublicLanguageProvider } from "@/components/public/PublicLanguageContext";

/** The hero's date line follows the page language (Intl), not a fixed English "MMM d, yyyy". */

function renderLine(language: string, startDate?: string, endDate?: string) {
  return render(
    <PublicLanguageProvider value={language}>
      <HeroInfoLine
        startDate={startDate}
        endDate={endDate}
        animationStyle="none"
        getAnimationSpeedClass={() => ""}
      />
    </PublicLanguageProvider>,
  );
}

describe("HeroInfoLine dates", () => {
  it("formats a date range in English", () => {
    const { container } = renderLine("en", "2026-06-12", "2026-06-14");
    expect(container.textContent).toBe("Jun 12, 2026 - Jun 14, 2026");
  });

  it("formats the same range in the page language (Spanish)", () => {
    const { container } = renderLine("es", "2026-06-12", "2026-06-14");
    expect(container.textContent).toContain("jun");
    expect(container.textContent).toContain("12");
    expect(container.textContent).not.toContain("Jun 12, 2026");
  });

  it("does not shift a date-only value by the viewer's time zone", () => {
    const { container } = renderLine("en", "2026-01-01");
    expect(container.textContent).toBe("Jan 1, 2026");
  });

  it("renders nothing for an unparseable date instead of throwing", () => {
    const { container } = renderLine("en", "not-a-date");
    expect(container.textContent).toBe("");
  });
});
