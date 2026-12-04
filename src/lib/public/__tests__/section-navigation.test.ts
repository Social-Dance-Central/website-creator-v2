import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  goToSection,
  sectionRoute,
  sectionHref,
  mainPageSections,
  subPageChildSections,
  sectionsForRoute,
  parentPageSlug,
  findSubPageSection,
  publishedSections,
} from "@/lib/public/section-navigation";
import type { Section } from "@/types";

const inlineSection = { id: "abc", navigation_mode: "menu", page_slug: null } as unknown as Section;
const pageSection = { id: "p1", navigation_mode: "page", page_slug: "about" } as unknown as Section;
// A hidden child section that renders on the "about" sub-page (owned by p1).
const childSection = {
  id: "child",
  navigation_mode: "hidden",
  hidden_location: "parent",
  hidden_parent_id: "p1",
} as unknown as Section;
const sections = [inlineSection, pageSection, childSection];
// A hidden page pinned to its own slug (a structural `metadata` page node) and a
// child section that renders on it — e.g. a ticket store on an event page.
const hiddenPageNode = {
  id: "hp",
  type: "metadata",
  navigation_mode: "hidden",
  hidden_location: "page",
  page_slug: "event",
} as unknown as Section;
const hiddenPageChild = {
  id: "tickets",
  navigation_mode: "hidden",
  hidden_location: "parent",
  hidden_parent_id: "hp",
} as unknown as Section;
const withHiddenPage = [...sections, hiddenPageNode, hiddenPageChild];

describe("sectionRoute", () => {
  it("resolves a page-mode section to its own route (page top)", () => {
    expect(sectionRoute("p1", sections)).toEqual({ slug: "about", pageTop: true });
  });

  it("resolves a hidden child to its owner page's sub-page", () => {
    expect(sectionRoute("child", sections)).toEqual({ slug: "about", pageTop: false });
  });

  it("resolves a child of a hidden page (own slug) to that page, not home", () => {
    expect(sectionRoute("tickets", withHiddenPage)).toEqual({ slug: "event", pageTop: false });
  });

  it("resolves an inline/home section to the home page (null slug)", () => {
    expect(sectionRoute("abc", sections)).toEqual({ slug: null, pageTop: false });
  });

  it("treats an unknown section as home", () => {
    expect(sectionRoute("nope", sections)).toEqual({ slug: null, pageTop: false });
  });
});

describe("sectionHref", () => {
  it("deep-links a sub-page section", () => {
    expect(sectionHref("child", sections)).toBe("/about#section-child");
  });

  it("deep-links a section on a hidden page to that page, not the home page", () => {
    expect(sectionHref("tickets", withHiddenPage)).toBe("/event#section-tickets");
  });

  it("uses a root anchor for a home section", () => {
    expect(sectionHref("abc", sections)).toBe("/#section-abc");
  });
});

/** Replace window.location with a writable stub so we can observe `href` sets. */
function stubLocation(pathname: string) {
  const loc = { pathname, hash: "", href: `https://site.com${pathname}` };
  Object.defineProperty(window, "location", { value: loc, writable: true, configurable: true });
  return loc;
}

describe("goToSection", () => {
  const originalLocation = window.location;

  beforeEach(() => {
    document.body.innerHTML = "";
  });

  afterEach(() => {
    Object.defineProperty(window, "location", { value: originalLocation, configurable: true });
    vi.restoreAllMocks();
  });

  it("page-mode target navigates to the route (production)", () => {
    const loc = stubLocation("/");
    goToSection("p1", { sections, doc: document, isPreview: false });
    expect(loc.href).toBe("/about");
  });

  it("page-mode target switches the preview pane (editor)", () => {
    stubLocation("/");
    const onPreviewNavigate = vi.fn();
    goToSection("p1", { sections, doc: document, isPreview: true, onPreviewNavigate });
    expect(onPreviewNavigate).toHaveBeenCalledWith("about");
  });

  it("production on a subpage defers an inline target to the home-page hash", () => {
    const loc = stubLocation("/eventos");
    goToSection("abc", { sections, doc: document, isPreview: false });
    expect(loc.href).toBe("/#section-abc");
  });

  it("production on the home page scrolls to the in-page element", () => {
    stubLocation("/");
    const el = document.createElement("div");
    el.id = "section-abc";
    const scrollIntoView = vi.fn();
    el.scrollIntoView = scrollIntoView;
    document.body.appendChild(el);
    goToSection("abc", { sections, doc: document, isPreview: false });
    expect(scrollIntoView).toHaveBeenCalled();
  });

  it("preview without a nav callback and no element falls back to real navigation", () => {
    // Reproduces the published-subpage bug: a 'preview' render with no preview
    // iframe / callback must not dead-end — it navigates home for real.
    const loc = stubLocation("/eventos");
    goToSection("abc", { sections, doc: document, isPreview: true });
    expect(loc.href).toBe("/#section-abc");
  });

  it("preview with a present element scrolls inside the previewed doc", () => {
    stubLocation("/");
    const el = document.createElement("div");
    el.id = "section-abc";
    const scrollIntoView = vi.fn();
    el.scrollIntoView = scrollIntoView;
    document.body.appendChild(el);
    goToSection("abc", { sections, doc: document, isPreview: true });
    expect(scrollIntoView).toHaveBeenCalled();
  });

  it("production deep-links a sub-page section from a different page", () => {
    const loc = stubLocation("/");
    goToSection("child", { sections, doc: document, isPreview: false });
    expect(loc.href).toBe("/about#section-child");
  });

  it("production scrolls directly when already on the section's sub-page", () => {
    stubLocation("/about");
    const el = document.createElement("div");
    el.id = "section-child";
    const scrollIntoView = vi.fn();
    el.scrollIntoView = scrollIntoView;
    document.body.appendChild(el);
    goToSection("child", { sections, doc: document, isPreview: false });
    expect(scrollIntoView).toHaveBeenCalled();
  });

  it("preview switches to the owner sub-page pane for a sub-page section", () => {
    stubLocation("/");
    const onPreviewNavigate = vi.fn();
    goToSection("child", { sections, doc: document, isPreview: true, onPreviewNavigate });
    expect(onPreviewNavigate).toHaveBeenCalledWith("about");
  });

  it("published + navigate: a cross-page section navigates client-side (no full reload)", () => {
    const loc = stubLocation("/");
    const navigate = vi.fn();
    goToSection("child", { sections, doc: document, isPreview: false, navigate });
    expect(navigate).toHaveBeenCalledWith("/about#section-child");
    // Must NOT fall back to a full-reload location assignment.
    expect(loc.href).toBe("https://site.com/");
  });

  it("published + navigate: a page-mode target navigates client-side", () => {
    const loc = stubLocation("/");
    const navigate = vi.fn();
    goToSection("p1", { sections, doc: document, isPreview: false, navigate });
    expect(navigate).toHaveBeenCalledWith("/about");
    expect(loc.href).toBe("https://site.com/");
  });

  it("published + navigate: an on-page target scrolls (no navigate) and syncs the hash", () => {
    stubLocation("/");
    const el = document.createElement("div");
    el.id = "section-abc";
    const scrollIntoView = vi.fn();
    el.scrollIntoView = scrollIntoView;
    document.body.appendChild(el);
    const navigate = vi.fn();
    const replaceState = vi.spyOn(window.history, "replaceState");
    goToSection("abc", { sections, doc: document, isPreview: false, navigate });
    expect(navigate).not.toHaveBeenCalled();
    expect(scrollIntoView).toHaveBeenCalled();
    expect(replaceState).toHaveBeenCalledWith(null, "", "#section-abc");
  });
});

describe("route section helpers", () => {
  const mk = (o: Record<string, unknown>) => ({ show: true, sort_order: 0, type: "text", ...o }) as unknown as Section;
  const all = [
    mk({ id: "z-main", sort_order: 3, navigation_mode: "menu" }),
    mk({ id: "a-main", sort_order: 1 }),
    mk({ id: "meta", type: "metadata", sort_order: 2, navigation_mode: "page", page_slug: "about" }),
    mk({ id: "child-b", sort_order: 6, navigation_mode: "hidden", hidden_location: "parent", hidden_parent_id: "meta" }),
    mk({ id: "child-a", sort_order: 5, navigation_mode: "hidden", hidden_location: "parent", hidden_parent_id: "meta" }),
    mk({ id: "child-off", show: false, navigation_mode: "hidden", hidden_location: "parent", hidden_parent_id: "meta" }),
    mk({ id: "hidden-main", sort_order: 7, navigation_mode: "hidden", hidden_location: "main" }),
    mk({ id: "hidden-unset", sort_order: 8, navigation_mode: "hidden" }),
    mk({ id: "off", show: false }),
    mk({ id: "own-page", navigation_mode: "page", page_slug: "pricing", sort_order: 9 }),
    mk({ id: "hidden-page", navigation_mode: "hidden", hidden_location: "page", page_slug: "secret", sort_order: 10 }),
  ];
  const ids = (list: Section[]) => list.map((s) => s.id);

  it("mainPageSections: shown, non-metadata, non-page sections incl. hidden→main, sorted", () => {
    expect(ids(mainPageSections(all))).toEqual(["a-main", "z-main", "hidden-main", "hidden-unset"]);
  });

  it("subPageChildSections: shown hidden children of the anchor, sorted", () => {
    expect(ids(subPageChildSections(all, all[2] as Section))).toEqual(["child-a", "child-b"]);
  });

  it("sectionsForRoute(null) is the home page", () => {
    expect(ids(sectionsForRoute(all, null))).toEqual(ids(mainPageSections(all)));
  });

  it("sectionsForRoute(slug): a metadata anchor contributes only its children", () => {
    expect(ids(sectionsForRoute(all, "about"))).toEqual(["child-a", "child-b"]);
  });

  it("sectionsForRoute(slug): a content anchor renders first, then its children", () => {
    expect(ids(sectionsForRoute(all, "pricing"))).toEqual(["own-page"]);
    expect(ids(sectionsForRoute(all, "secret"))).toEqual(["hidden-page"]);
  });

  it("sectionsForRoute: unknown slug has no sections", () => {
    expect(sectionsForRoute(all, "nope")).toEqual([]);
  });
});

describe("parentPageSlug", () => {
  const node = (id: string, extra: Record<string, unknown> = {}) =>
    ({ id, show: true, navigation_mode: "page", ...extra }) as unknown as Section;

  it("returns the nearest ancestor that owns a URL, skipping URL-less containers", () => {
    const all = [
      node("info", { page_slug: "info" }),
      node("group", { navigation_mode: "submenu", parent_section_id: "info" }),
      node("venue", { page_slug: "venue", parent_section_id: "group" }),
    ];
    expect(parentPageSlug(all, all[2]!)).toBe("info");
  });

  it("is null for a top-level page, a missing parent or a cycle", () => {
    const top = node("top", { page_slug: "top" });
    expect(parentPageSlug([top], top)).toBeNull();
    const orphan = node("orphan", { page_slug: "orphan", parent_section_id: "gone" });
    expect(parentPageSlug([orphan], orphan)).toBeNull();
    const a = node("a", { parent_section_id: "b" });
    const b = node("b", { parent_section_id: "a" });
    expect(parentPageSlug([a, b], a)).toBeNull();
  });
});

describe("findSubPageSection", () => {
  const node = (id: string, extra: Partial<Section> = {}) =>
    ({ id, type: "metadata", show: true, navigation_mode: "page", page_slug: id, ...extra }) as unknown as Section;
  const all = [
    node("info", { show: false }),
    node("venue", { parent_section_id: "info" }),
    node("faq"),
  ];

  it("finds a published page", () => {
    expect(findSubPageSection(all, "faq")?.id).toBe("faq");
  });

  it("does not find a hidden page or a page nested under one", () => {
    expect(findSubPageSection(all, "info")).toBeUndefined();
    expect(findSubPageSection(all, "venue")).toBeUndefined();
  });

  it("finds both in the editor preview (includeHidden)", () => {
    expect(findSubPageSection(all, "info", { includeHidden: true })?.id).toBe("info");
    expect(findSubPageSection(all, "venue", { includeHidden: true })?.id).toBe("venue");
  });
});

describe("publishedSections", () => {
  it("drops hidden sections and everything a hidden page takes with it", () => {
    const all = [
      { id: "home", type: "about", show: true, navigation_mode: "menu" },
      { id: "off", type: "about", show: false, navigation_mode: "menu" },
      { id: "info", type: "metadata", show: false, navigation_mode: "page", page_slug: "info" },
      { id: "venue", type: "metadata", show: true, navigation_mode: "page", page_slug: "venue", parent_section_id: "info" },
      { id: "faq", type: "metadata", show: true, navigation_mode: "page", page_slug: "faq" },
    ] as unknown as Section[];
    expect(publishedSections(all).map((s) => s.id)).toEqual(["home", "faq"]);
  });
});
