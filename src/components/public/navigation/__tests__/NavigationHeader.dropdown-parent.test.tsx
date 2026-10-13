/**
 * @file NavigationHeader.dropdown-parent.test.tsx
 * @description Opt-in "parent page as the first dropdown option" (nav_dropdown_parent_link)
 * and site-relative external menu URLs.
 */
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { NavigationHeader } from "@/components/public/navigation/NavigationHeader";
import type { Section } from "@/types";

function makeSection(overrides: Partial<Section> & { id: string; label: string }): Section {
  return {
    type: "metadata",
    show: true,
    navigation_mode: "page",
    layout: "card",
    content: {},
    sort_order: 0,
    ...overrides,
  } as unknown as Section;
}

const SECTIONS = [
  makeSection({ id: "training", label: "Entrenamiento", page_slug: "entrenamiento" }),
  makeSection({ id: "seniors", label: "Adultos Mayores", page_slug: "adultos-mayores", parent_section_id: "training" }),
  makeSection({ id: "pregnancy", label: "Embarazo y Posparto", page_slug: "embarazo", parent_section_id: "training" }),
  // A URL-less container page: no destination of its own.
  makeSection({ id: "container", label: "Más", page_slug: "" }),
  makeSection({ id: "faq", label: "FAQ", page_slug: "faq", parent_section_id: "container" }),
];

function hrefsOf(container: HTMLElement): string[] {
  return [...container.querySelectorAll("a")].map((a) => a.getAttribute("href") ?? "");
}

describe("NavigationHeader — dropdown parent link", () => {
  const count = (hrefs: string[], href: string) => hrefs.filter((h) => h === href).length;

  it("is off by default: the parent only appears as the dropdown trigger", () => {
    const { container } = render(<MemoryRouter><NavigationHeader sections={SECTIONS} /></MemoryRouter>);
    expect(count(hrefsOf(container), "/entrenamiento")).toBe(1);
  });

  it("lists the parent page as the FIRST dropdown option when enabled", () => {
    const { container } = render(
      <MemoryRouter><NavigationHeader sections={SECTIONS} navDropdownParentLink /></MemoryRouter>,
    );
    const hrefs = hrefsOf(container);
    expect(count(hrefs, "/entrenamiento")).toBe(2);
    const dropdown = hrefs.filter((h) => ["/entrenamiento", "/adultos-mayores", "/embarazo"].includes(h));
    // trigger, then the new first option, then the original children in order.
    expect(dropdown).toEqual(["/entrenamiento", "/entrenamiento", "/adultos-mayores", "/embarazo"]);
  });

  it("repeats the parent under its own name", () => {
    const { getAllByText } = render(
      <MemoryRouter><NavigationHeader sections={SECTIONS} navDropdownParentLink /></MemoryRouter>,
    );
    // Trigger + the duplicated first option.
    expect(getAllByText("Entrenamiento")).toHaveLength(2);
  });

  it("adds nothing for URL-less container parents (no destination of their own)", () => {
    const off = hrefsOf(render(<MemoryRouter><NavigationHeader sections={SECTIONS} /></MemoryRouter>).container);
    const on = hrefsOf(
      render(<MemoryRouter><NavigationHeader sections={SECTIONS} navDropdownParentLink /></MemoryRouter>).container,
    );
    // Only the Entrenamiento option is added; the "Más" container gains nothing.
    expect(on.length - off.length).toBe(1);
  });
});

describe("NavigationHeader — external menu links", () => {
  it("keeps a site-relative path instead of turning it into https:///path", () => {
    const sections = [
      makeSection({
        id: "ext",
        label: "Entrenamiento (todo)",
        navigation_mode: "external",
        content: { external_url: "/entrenamiento", external_new_tab: false },
      }),
    ];
    const { container } = render(<MemoryRouter><NavigationHeader sections={sections} /></MemoryRouter>);
    expect(hrefsOf(container)).toContain("/entrenamiento");
    expect(hrefsOf(container).some((h) => h.startsWith("https:///"))).toBe(false);
  });
});
