/**
 * @file app-config.ts
 * @description Resolves a page's app-mode settings (Settings tab → App) into one
 * normalized object with defaults. Every public renderer (PublicLanding,
 * SectionPagePreview, PageChrome, AppMenu) and the export reads app-mode look
 * settings through here so the defaults can never drift between them.
 * The title glow is site-wide (it styles the visible page title any site can
 * show — see showsPageTitle); everything else only applies in app mode.
 * Export-safe: pure, no React / store / editor imports.
 */

import { isPluginEnabled } from "@/lib/public/app-plugins";
import { toPlainText } from "@/lib/public/rich-text";
import type { Page } from "@/types";

export type AppHomeLayout = "stacked" | "overlay";
export type AppMenuStyle = "theme" | "glass" | "outline";
export type AppHeaderStyle = "app" | "site";
export type AppFooterStyle = "compact" | "full";
export type AppMenuDepth = "all" | "top";

export interface AppConfig {
  /** `page.app_mode === true`. */
  enabled: boolean;
  /** stacked = hero, then menu · overlay = menu over a full-screen hero background. */
  homeLayout: AppHomeLayout;
  /** theme = the site's button style · glass = translucent pills · outline. */
  menuStyle: AppMenuStyle;
  /** Home menu: all = every page, flattened · top = top-level pages only. */
  menuDepth: AppMenuDepth;
  /** Sub-page header: app = back button + centered logo · site = the normal navbar. */
  headerStyle: AppHeaderStyle;
  /** compact = "Powered by" + round social icons on home, none on sub-pages · full = the normal footer. */
  footerStyle: AppFooterStyle;
  /** Neon glow on visible page titles (any site). */
  titleGlow: boolean;
  /** Teams & scores plugin: team-styled sessions, the Teams section and the home scoreboard. */
  teams: boolean;
  /** My schedule plugin: session bookmarks and the share-to-Instagram story image. */
  mySchedule: boolean;
  /** App mode setting (Admin → App mode, on by default): phone-only "add to home screen" banner. */
  installBanner: boolean;
  /** Installed-app name (manifest `name`). */
  name: string;
  /** Home-screen label (manifest `short_name`), ≤ 12 chars recommended. */
  shortName: string;
  /** Square app icon (≥ 512px) used for the home-screen / PWA icons. */
  icon?: string;
  /** Browser/OS chrome colour; defaults to the page background colour. */
  themeColor?: string;
  /** Launch (splash) screen background (manifest `background_color`); defaults to the page background. */
  splashColor?: string;
}

const pick = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
  typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;

export function resolveAppConfig(page: Partial<Page>): AppConfig {
  const title = toPlainText(page.title ?? "").trim();
  const name = page.app_name?.trim() || title || "App";
  return {
    enabled: page.app_mode === true,
    homeLayout: pick(page.app_home_layout, ["stacked", "overlay"], "stacked"),
    menuStyle: pick(page.app_menu_style, ["theme", "glass", "outline"], "theme"),
    menuDepth: pick(page.app_menu_depth, ["all", "top"], "all"),
    headerStyle: pick(page.app_header_style, ["app", "site"], "app"),
    footerStyle: pick(page.app_footer_style, ["compact", "full"], "compact"),
    titleGlow: page.app_title_glow === true,
    teams: isPluginEnabled(page, "teams"),
    mySchedule: isPluginEnabled(page, "my_schedule"),
    installBanner: page.app_mode === true && page.app_install_banner !== false,
    name,
    shortName: page.app_short_name?.trim() || name.slice(0, 12),
    icon: page.app_icon?.trim() || undefined,
    themeColor: page.app_theme_color?.trim() || page.color_background || undefined,
    splashColor: page.app_splash_color?.trim() || page.color_background || undefined,
  };
}

/**
 * Whether a sub-page shows its visible page title (+ subtitle). The page node's
 * own `show_page_title` wins; unset, app sub-pages show it and website sub-pages
 * don't (they keep the visually hidden SEO <h1>).
 */
export function showsPageTitle(app: Pick<AppConfig, "enabled">, nodeContent: Record<string, unknown> | undefined): boolean {
  const own = nodeContent?.show_page_title;
  return typeof own === "boolean" ? own : app.enabled;
}
