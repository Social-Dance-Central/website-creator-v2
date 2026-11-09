/**
 * @file build-nav-items.ts
 * @description Pure builder for the public navigation tree. Shared by the navbar
 * (NavigationHeader → desktop + MobileMenu) and the app-mode home menu (AppMenu)
 * so both list exactly the same pages, in the same order, with the same rules.
 */

import { hiddenPageSectionIds } from "@shared/page-visibility";
import { isSpacerSection } from "@/lib/section-layout-matrix";
import type { Section } from "@/types";
import type { NavItem } from "./navigation-types";

interface BuildNavItemsOptions {
  /** Prepend a "Home" item (leftmost) that navigates to the main page. */
  showHomeNavLink?: boolean;
  /** Label for the Home item; falls back to "Home" when blank. */
  homeNavLabel?: string;
  /** List each dropdown's parent (when it has its own destination) as its first option. */
  dropdownParentLink?: boolean;
}

/** Build the root nav items (with nested children) from the visible sections. */
export function buildNavItems(allSections: Section[], options: BuildNavItemsOptions = {}): NavItem[] {
  // A hidden page takes the pages nested under it out of the menu too, instead of
  // promoting them to the top level.
  const hiddenByPage = hiddenPageSectionIds(allSections);
  const sections = hiddenByPage.size > 0 ? allSections.filter((s) => !hiddenByPage.has(s.id)) : allSections;
  const navItemMap = new Map<string, NavItem>();
  const hasNavChildren = (id: string) =>
    sections.some((s) => s.show && s.parent_section_id === id &&
      (s.navigation_mode === "submenu" || s.navigation_mode === "page"));

  sections.forEach((section) => {
    if (!section.show) return;
    if (isSpacerSection(section.type)) return; // spacer cards are never nav targets
    const navMode = section.navigation_mode ?? "menu";
    if (navMode === "hidden") return;
    // A page without a URL is a draft: it renders nowhere, so it gets no link —
    // unless it is the parent of a submenu, in which case it stays as the dropdown.
    if (navMode === "page" && !section.page_slug && !hasNavChildren(section.id)) return;

    if (navMode === "external") {
      // An external link owns no route: its destination + open-in-new-tab live in
      // the metadata section's content. Skip it entirely when no URL is set.
      const content = section.content as { external_url?: string; external_new_tab?: boolean };
      const rawUrl = (content.external_url ?? "").trim();
      if (!rawUrl) return;
      // Same normalisation as Footer Links (FooterSection): bare domains gain an
      // https:// scheme, and this also neutralises a `javascript:`/`data:` target
      // (it becomes an inert `https://javascript:…` URL rather than executing).
      // A site-relative path ("/entrenamiento") stays as-is instead of becoming the
      // broken "https:///entrenamiento".
      const isSitePath = rawUrl.startsWith("/") && !rawUrl.startsWith("//");
      const externalUrl = rawUrl.startsWith("http") || isSitePath ? rawUrl : `https://${rawUrl}`;
      navItemMap.set(section.id, {
        id: section.id,
        label: section.label,
        type: "external",
        target: externalUrl,
        newTab: content.external_new_tab !== false,
        children: [],
      });
      return;
    }

    navItemMap.set(section.id, {
      id: section.id,
      label: section.label,
      type: navMode === "page" ? "page" : "scroll",
      target:
        navMode === "page" && section.page_slug
          ? `/${section.page_slug}`
          : section.id,
      children: [],
    });
  });

  const rootItems: NavItem[] = [];

  sections.forEach((section) => {
    if (!section.show) return;
    const navMode = section.navigation_mode ?? "menu";
    const navItem = navItemMap.get(section.id);
    if (!navItem) return;

    if (
      (navMode === "submenu" || navMode === "page" || navMode === "external") &&
      section.parent_section_id
    ) {
      const parent = navItemMap.get(section.parent_section_id);
      if (parent) {
        parent.children = parent.children ?? [];
        parent.children.push(navItem);
      } else if (navMode === "page" || navMode === "external") {
        // A page/external whose parent is missing still shows at the top level
        // (a submenu with no parent has no destination, so it's dropped).
        rootItems.push(navItem);
      }
    } else if (navMode === "menu" || navMode === "page" || navMode === "external") {
      rootItems.push(navItem);
    }
  });

  // Optional: list each dropdown's parent as its first option, so a parent page is
  // reachable from its menu (visitors rarely click the parent label itself). Only
  // for parents with their own destination — a URL-less page that is merely a
  // dropdown container (target = its section id) is skipped.
  if (options.dropdownParentLink) {
    const addParentLinks = (items: NavItem[]) => {
      for (const item of items) {
        if (!item.children || item.children.length === 0) continue;
        addParentLinks(item.children);
        const hasDestination =
          item.type === "external" || item.type === "scroll" ||
          (item.type === "page" && item.target.startsWith("/"));
        if (!hasDestination) continue;
        item.children.unshift({
          id: `${item.id}__parent`,
          label: item.label,
          type: item.type,
          target: item.target,
          newTab: item.newTab,
          children: [],
        });
      }
    };
    addParentLinks(rootItems);
  }

  // Optional "Home" link: leftmost item, navigates to the main page (same
  // destination as the logo). Rendered via the "home" item type in both the
  // desktop and mobile menus.
  if (options.showHomeNavLink) {
    rootItems.unshift({
      id: "__home__",
      label: options.homeNavLabel?.trim() || "Home",
      type: "home",
      target: "/",
      children: [],
    });
  }

  return rootItems;
}

/**
 * The app-mode home menu: every page and external link in nav order, flattened
 * depth-first (a parent page is followed by its child pages). Scroll items are
 * dropped — in app mode the home page renders no sections to scroll to — and so
 * are Home items and destination-less submenu parents.
 */
export function buildAppMenuItems(navItems: NavItem[]): NavItem[] {
  const out: NavItem[] = [];
  const walk = (items: NavItem[]) => {
    for (const item of items) {
      if (isMenuDestination(item)) out.push({ ...item, children: [] });
      if (item.children?.length) walk(item.children);
    }
  };
  walk(navItems);
  return out;
}

/** `page_menu` source value that lists the site's top-level pages. */
export const PAGE_MENU_TOP = "__top__";

/** True for an item a menu button can open: a page with its own URL, or an external link. */
function isMenuDestination(item: NavItem): boolean {
  // A slug-less page kept only as a submenu parent has its section id (not a
  // "/slug" route) as target — it has no destination of its own.
  return (item.type === "page" && item.target.startsWith("/")) || item.type === "external";
}

/**
 * One level of menu buttons: the direct sub-pages of `parentId` (`null` = the
 * site's top-level pages). Unlike {@link buildAppMenuItems} it does NOT flatten —
 * a sub-page with its own sub-pages is one button, and its children are listed
 * by a Page menu on that sub-page. Items without a destination of their own
 * (URL-less dropdown containers) are looked through, so their children still show.
 * Unknown `parentId` → `[]`.
 */
export function buildPageMenuItems(navItems: NavItem[], parentId: string | null): NavItem[] {
  const findChildren = (items: NavItem[]): NavItem[] | null => {
    for (const item of items) {
      if (item.id === parentId) return item.children ?? [];
      const hit = findChildren(item.children ?? []);
      if (hit) return hit;
    }
    return null;
  };
  const level = parentId === null ? navItems : (findChildren(navItems) ?? []);

  const out: NavItem[] = [];
  const walk = (items: NavItem[]) => {
    for (const item of items) {
      if (isMenuDestination(item)) out.push({ ...item, children: [] });
      else if (item.children?.length) walk(item.children);
    }
  };
  walk(level);
  return out;
}

/**
 * The page a Page menu section lists the sub-pages of. `source` is the section's
 * setting: `PAGE_MENU_TOP` → top level (`null`); a page id → that page; empty →
 * the page the section sits on (its sub-page anchor, or top level on the home page).
 */
export function pageMenuParentId(
  section: Pick<Section, "id" | "navigation_mode" | "hidden_location" | "hidden_parent_id">,
  source: string | undefined,
): string | null {
  if (source === PAGE_MENU_TOP) return null;
  if (source) return source;
  if (section.hidden_location === "parent" && section.hidden_parent_id) return section.hidden_parent_id;
  if (section.navigation_mode === "page") return section.id;
  return null;
}
