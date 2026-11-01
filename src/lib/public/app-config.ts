/**
 * @file app-config.ts
 * @description Resolves a page's app-mode settings (Settings tab → App) into one
 * normalized object with defaults. Every public renderer (PublicLanding,
 * SectionPagePreview, PageChrome, AppMenu) and the export reads app-mode look
 * settings through here so the defaults can never drift between them.
 * The title glow is site-wide (it styles the visible page title any site can
 * show — see showsPageTitle); everything else only applies in app mode.
 * Plugin flags come from the plugin contract (`resolveAppPlugins`, @shared/app-plugins)
 * and the name / short name / colours from `resolveAppIdentity` (@shared/app-identity).
 * Export-safe: pure, no React / store / editor imports.
 */

import { enabledPlugins, resolveAppPlugins } from "@/lib/public/app-plugins";
import { sectionTypeRenders } from "@/constants/section-types";
import { appBackendFromPage, type AppBackendPublic } from "@/lib/public/organizer-api";
import { resolveAppIdentity } from "@shared/app-identity";
import { isValidTimeZone } from "@shared/session-reminders";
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
  /** Notifications plugin, live only with a published app backend AND push keys: prompt, bell, popup. */
  notifications: boolean;
  /** QR code wristbands plugin, live only with a published app backend (/manage + profile pages). */
  wristbands: boolean;
  /**
   * Session reminders: notifications + My schedule + a valid festival time zone
   * (`app_timezone`). The app then mirrors bookmarks to the backend and server.js
   * reminds before bookmarked sessions (the export bakes the same condition).
   */
  reminders: boolean;
  /** The festival app backend the page was published with (null without one). */
  backend: AppBackendPublic | null;
  /** The site's VAPID public key ("" until generated in Admin → App backend). */
  pushPublicKey: string;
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

/** The VAPID public key shape PushManager accepts: 65-byte uncompressed P-256 point, base64url (87 chars, starts with "B"). */
export function isPushPublicKey(value: unknown): value is string {
  return typeof value === "string" && /^B[A-Za-z0-9_-]{86}$/.test(value.trim());
}

export function resolveAppConfig(page: Partial<Page>): AppConfig {
  const backend = appBackendFromPage(page);
  const pushPublicKey = isPushPublicKey(page.app_push_public_key) ? page.app_push_public_key.trim() : "";
  // The plugin contract (server/shared/app-plugins.ts): `ready` = app mode + switch + needs met.
  const plugins = resolveAppPlugins(page, { backendOk: backend !== null, pushKeyOk: pushPublicKey !== "" });
  const notifications = plugins.notifications.ready;
  const mySchedule = plugins.my_schedule.ready;
  const identity = resolveAppIdentity(page).inApp;
  return {
    enabled: page.app_mode === true,
    homeLayout: pick(page.app_home_layout, ["stacked", "overlay"], "stacked"),
    menuStyle: pick(page.app_menu_style, ["theme", "glass", "outline"], "theme"),
    menuDepth: pick(page.app_menu_depth, ["all", "top"], "all"),
    headerStyle: pick(page.app_header_style, ["app", "site"], "app"),
    footerStyle: pick(page.app_footer_style, ["compact", "full"], "compact"),
    titleGlow: page.app_title_glow === true,
    teams: plugins.teams.ready,
    mySchedule,
    installBanner: page.app_mode === true && page.app_install_banner !== false,
    notifications,
    wristbands: plugins.wristbands.ready,
    reminders: notifications && mySchedule && isValidTimeZone(page.app_timezone),
    backend,
    pushPublicKey,
    name: identity.name,
    shortName: identity.shortName,
    icon: identity.icon,
    themeColor: identity.themeColor,
    splashColor: identity.splashColor,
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

/**
 * `sections` without the ones whose type renders nothing on this page (see
 * `sectionTypeRenders`): app-only types (schedule, teams, session list, page menu)
 * drop out while app mode — or their plugin — is off, so the page renderers emit no
 * empty wrapper or stray title for them.
 */
export function withRenderableTypes<S extends { type: string }>(sections: readonly S[], page: Partial<Page>): S[] {
  const plugins = enabledPlugins(page);
  const appMode = page.app_mode === true;
  return sections.filter((s) => sectionTypeRenders(s.type, appMode, plugins));
}
