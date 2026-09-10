/**
 * @file NavigationHeader.draft-page.test.tsx
 * @description A page node without a URL is a draft: it renders nowhere, so the
 * navigation must not link to it (previously it fell back to a dead scroll target).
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

describe("NavigationHeader — draft pages", () => {
  it("omits page nodes that have no slug yet and keeps the ones that do", () => {
    const sections = [
      makeSection({ id: "festival", label: "Festival", page_slug: "festival" }),
      makeSection({ id: "draft", label: "Draft page", page_slug: "" }),
      makeSection({ id: "nokey", label: "Legacy draft" }),
    ];
    const { container, queryByText, getByText } = render(
      <MemoryRouter>
        <NavigationHeader sections={sections} />
      </MemoryRouter>,
    );
    expect(getByText("Festival")).toBeInTheDocument();
    expect(queryByText("Draft page")).toBeNull();
    expect(queryByText("Legacy draft")).toBeNull();
    const hrefs = [...container.querySelectorAll("a")].map((a) => a.getAttribute("href"));
    expect(hrefs).toContain("/festival");
  });

  it("keeps a slugless page that parents a submenu so the dropdown still renders", () => {
    const sections = [
      makeSection({ id: "events", label: "Events", page_slug: "" }),
      makeSection({ id: "schedule", label: "Schedule", type: "about", navigation_mode: "submenu", parent_section_id: "events" }),
    ];
    const { getByText } = render(
      <MemoryRouter>
        <NavigationHeader sections={sections} />
      </MemoryRouter>,
    );
    expect(getByText("Events")).toBeInTheDocument();
  });
});
