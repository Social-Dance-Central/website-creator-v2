import { describe, it, expect, vi, beforeAll } from "vitest";

beforeAll(() => {
  if (!window.matchMedia) {
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
  }
});
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import type { Page, Section } from "@/types";

vi.mock("@/components/public/sections/SectionRenderer", () => ({
  SectionRenderer: ({ section }: { section: Section }) => (
    <div data-testid={`section-renderer-${section.id}`} />
  ),
}));
vi.mock("@/hooks/public/use-schema-org", () => ({ useSchemaOrg: vi.fn() }));
vi.mock("@/hooks/public/use-hash-scroll", () => ({ useHashScroll: vi.fn() }));

import { SectionPagePreview } from "@/components/public/SectionPagePreview";

const NODE = {
  id: "node-factions",
  type: "metadata",
  label: "Factions",
  show: true,
  sort_order: 0,
  layout: "card",
  navigation_mode: "page",
  page_slug: "factions",
  content: { page_subtitle: "Three factions. One city." },
} as unknown as Section;

const CHILD = {
  id: "child-1",
  type: "about",
  label: "Intro",
  show: true,
  sort_order: 1,
  layout: "card",
  navigation_mode: "hidden",
  hidden_location: "parent",
  hidden_parent_id: "node-factions",
  content: {},
} as unknown as Section;

function makePage(overrides: Partial<Page> = {}, node: Section = NODE): Page {
  return {
    id: "page-1",
    owner_id: "owner-1",
    title: "Bachata Beyond 2026",
    logo: "https://cdn.example/logo.png",
    app_mode: true,
    social_links: [{ platform: "instagram", url: "https://instagram.com/x" }],
    sections: [node, CHILD],
    ...overrides,
  } as unknown as Page;
}

const renderSub = (page: Page, props: Record<string, unknown> = {}) =>
  render(
    <MemoryRouter>
      <SectionPagePreview page={page} slug="factions" {...props} />
    </MemoryRouter>,
  );

describe("SectionPagePreview — app mode", () => {
  it("renders a page's app-only sections in app mode and drops them (title included) when app mode is off", () => {
    const appOnly = ["schedule", "teams", "session_list", "page_menu"].map((type, i) => ({
      ...CHILD,
      id: `app-${type}`,
      type,
      label: `App ${type}`,
      sort_order: 2 + i,
    }) as unknown as Section);
    const sections = [NODE, CHILD, ...appOnly];
    const on = renderSub(makePage({ app_teams: true, sections } as Partial<Page>));
    for (const section of appOnly) expect(screen.getByTestId(`section-renderer-${section.id}`)).toBeTruthy();
    on.unmount();

    renderSub(makePage({ app_mode: false, app_teams: true, sections } as Partial<Page>));
    expect(screen.getByTestId("section-renderer-child-1")).toBeTruthy();
    for (const section of appOnly) {
      expect(screen.queryByTestId(`section-renderer-${section.id}`)).toBeNull();
      expect(screen.queryByText(section.label)).toBeNull();
    }
  });

  it("renders the app header (back + centred logo) instead of the navbar, and no footer", () => {
    renderSub(makePage());
    expect(document.querySelector("[data-app-header]")).not.toBeNull();
    expect(screen.getByRole("link", { name: "Back to home" })).toHaveAttribute("href", "/");
    expect(document.querySelector("footer")).toBeNull();
  });

  it("shows the page label as a visible h1 with its subtitle", () => {
    renderSub(makePage());
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1).toHaveTextContent("Factions");
    expect(h1.className).not.toContain("sr-only");
    expect(screen.getByText("Three factions. One city.")).toBeInTheDocument();
  });

  it("adds the neon glow only when enabled", () => {
    renderSub(makePage());
    expect(screen.getByRole("heading", { level: 1 }).style.textShadow).toBe("");
    document.body.innerHTML = "";
    renderSub(makePage({ app_title_glow: true }));
    expect(screen.getByRole("heading", { level: 1 }).style.textShadow).toContain("--glow-color");
  });

  it("keeps the title screen-reader-only when the page turns it off", () => {
    renderSub(makePage({}, { ...NODE, content: { show_page_title: false } } as unknown as Section));
    expect(screen.getByRole("heading", { level: 1 }).className).toContain("sr-only");
  });

  it("can use the normal navbar and full footer instead", () => {
    renderSub(makePage({ app_header_style: "site", app_footer_style: "full" }));
    expect(document.querySelector("[data-app-header]")).toBeNull();
    expect(document.querySelector("footer")).not.toBeNull();
  });

  it("navigates the editor preview home from the back button", () => {
    const onPreviewNavigate = vi.fn();
    renderSub(makePage(), { isPreview: true, onPreviewNavigate });
    fireEvent.click(screen.getByRole("button", { name: "Back to home" }));
    expect(onPreviewNavigate).toHaveBeenCalledWith(null);
  });

  it("is unchanged for regular websites", () => {
    renderSub(makePage({ app_mode: false }));
    expect(document.querySelector("[data-app-header]")).toBeNull();
    expect(screen.getByRole("heading", { level: 1 }).className).toContain("sr-only");
  });

  it("sends the back button to the parent page when there is one", () => {
    const parent = { ...NODE, id: "node-info", label: "Info", page_slug: "info", content: {} } as unknown as Section;
    const page = makePage({}, { ...NODE, parent_section_id: "node-info" } as unknown as Section);
    renderSub({ ...page, sections: [parent, ...(page.sections ?? [])] } as Page);
    expect(screen.getByRole("link", { name: "Back" })).toHaveAttribute("href", "/info");
  });
});

describe("SectionPagePreview — website opt-ins", () => {
  const web = (overrides: Partial<Page> = {}, node: Section = NODE) => makePage({ app_mode: false, ...overrides }, node);

  it("shows the visible page title when the page turns it on", () => {
    renderSub(web({ app_title_glow: true }, { ...NODE, content: { show_page_title: true } } as unknown as Section));
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1.className).not.toContain("sr-only");
    expect(h1.style.textShadow).toContain("--glow-color");
  });

  it("ignores the app header and compact footer settings (app mode only)", () => {
    renderSub(web({ app_header_style: "app", app_footer_style: "compact" }));
    expect(document.querySelector("[data-app-header]")).toBeNull();
    expect(document.querySelector("[data-app-footer]")).toBeNull();
    expect(document.querySelector("footer")).not.toBeNull();
  });
});
