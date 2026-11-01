/**
 * @file AppMenu.tsx
 * @description App-mode home menu: one full-width button per page (and external
 * link) of the site, in navigation order. Rendered by PublicLanding in place of
 * the home page's sections when `page.app_mode === true`, so the site opens like
 * a phone app whose main screen is a menu of its pages.
 *
 * Which pages (Settings → App → Home menu, `app_menu_depth`): "all" lists every
 * page flattened (default); "top" lists top-level pages only — their sub-pages are
 * listed by a Page menu section on each page (Home → Info → Venue, FAQ).
 * Button look (Settings → App → Menu buttons, `app_menu_style`) and rendering are
 * the shared PageMenu. Chrome-free / site-theme only: this ships to exports.
 */

import { useMemo } from "react";
import type { AppMenuDepth, AppMenuStyle } from "@/lib/public/app-config";
import { t } from "@/lib/public/ui-strings";
import { PageMenu } from "./PageMenu";
import { usePublicLanguageCode } from "./PublicLanguageContext";
import { buildAppMenuItems, buildNavItems, buildPageMenuItems } from "./navigation/build-nav-items";
import type { EffectiveColors, Page, Section, StyleSettings } from "@/types";

interface AppMenuProps {
  page: Page;
  /** All visible sections (incl. page nodes) — the same source as the navbar. */
  sections: Section[];
  effectiveColors: EffectiveColors;
  styleSettings: StyleSettings;
  menuStyle?: AppMenuStyle;
  menuDepth?: AppMenuDepth;
  className?: string;
}

export function AppMenu({ sections, menuDepth = "all", ...rest }: AppMenuProps) {
  const lang = usePublicLanguageCode();
  const items = useMemo(() => {
    const nav = buildNavItems(sections);
    return menuDepth === "top" ? buildPageMenuItems(nav, null) : buildAppMenuItems(nav);
  }, [sections, menuDepth]);

  return (
    <PageMenu
      {...rest}
      items={items}
      sections={sections}
      ariaLabel={t("appMenuLabel", lang)}
      emptyHint="Add pages in the Pages tab to build your app menu."
      dataAttrs={{ "data-app-menu": true, "data-app-menu-style": rest.menuStyle ?? "theme" }}
    />
  );
}
