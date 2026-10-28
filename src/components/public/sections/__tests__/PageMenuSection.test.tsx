import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import PageMenuSection from "../PageMenuSection";
import { PreviewNavProvider } from "@/components/public/PreviewNavContext";
import type { EffectiveColors, Page, Section, StyleSettings } from "@/types";

const node = (id: string, extra: Record<string, unknown> = {}) =>
  ({ id, type: "metadata", label: id, show: true, sort_order: 0, layout: "card", navigation_mode: "page", content: {}, ...extra }) as unknown as Section;

const SECTIONS = [
  node("Info", { page_slug: "info" }),
  node("Venue", { page_slug: "venue", parent_section_id: "Info" }),
  node("FAQ", { page_slug: "faq", parent_section_id: "Info" }),
  node("Parking", { page_slug: "parking", parent_section_id: "Venue" }),
  node("Hidden", { page_slug: "hidden", parent_section_id: "Info", show: false }),
];

const renderMenu = (parentId: string | null, menuStyle: "theme" | "glass" | "outline" = "glass", sections = SECTIONS) =>
  render(
    <MemoryRouter>
      <PageMenuSection
        parentId={parentId}
        menuStyle={menuStyle}
        page={{ id: "p", sections } as unknown as Page}
        sections={sections}
        effectiveColors={{} as EffectiveColors}
        styleSettings={{ animationStyle: "none" } as StyleSettings}
      />
    </MemoryRouter>,
  );

describe("PageMenuSection", () => {
  it("links to the page's visible direct sub-pages", () => {
    renderMenu("Info");
    const links = screen.getAllByRole("link");
    expect(links.map((l) => l.textContent)).toEqual(["Venue", "FAQ"]);
    expect(links.map((l) => l.getAttribute("href"))).toEqual(["/venue", "/faq"]);
    expect(screen.getByRole("navigation", { name: "Page menu" })).toHaveAttribute("data-page-menu-style", "glass");
  });

  it("lists top-level pages for a null parent", () => {
    renderMenu(null, "outline");
    expect(screen.getAllByRole("link").map((l) => l.textContent)).toEqual(["Info"]);
  });

  it("renders nothing on a published page with no sub-pages", () => {
    const { container } = renderMenu("FAQ");
    expect(container).toBeEmptyDOMElement();
  });

  it("explains the empty menu in the editor preview", () => {
    render(
      <PreviewNavProvider value={() => {}}>
        <PageMenuSection
          parentId="FAQ"
          menuStyle="theme"
          page={{ id: "p", sections: SECTIONS } as unknown as Page}
          sections={SECTIONS}
          effectiveColors={{} as EffectiveColors}
          styleSettings={{ animationStyle: "none" } as StyleSettings}
        />
      </PreviewNavProvider>,
    );
    expect(screen.getByText(/No sub-pages yet/)).toBeInTheDocument();
  });
});
