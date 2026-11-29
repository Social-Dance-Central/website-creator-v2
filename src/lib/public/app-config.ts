/**
 * @file app-config.ts
 * @description Resolves a page's app-mode settings (Settings tab → App) into one
 * normalized object with defaults. Every public renderer (PublicLanding,
 * SectionPagePreview, PageChrome, AppMenu) and the export reads app-mode look
 * settings through here so the defaults can never drift between them.
 * The title glow is site-wide (it styles the visible page title any site can
 * show — see showsPageTitle); everything else only applies in app mode.
 * Plugin flags come from the plugin contract (`resolveAppPlugins`, @shared/app-plugins)
 * with the backend and push key checked by the same validators as the export and the
 * editor (@shared/app-backend), and the name / short name / colours from
 * `resolveAppIdentity` (@shared/app-identity).
 * Export-safe: pure, no React / store / editor imports.
 */

import { enabledPlugins, resolveAppPlugins } from "@shared/app-plugins";
import { sectionTypeRenders } from "@/constants/section-types";
import { appBackendFromPage, type AppBackendPublic } from "@/lib/public/app-backend-public";
import { isVapidPublicKey } from "@shared/app-backend";
import { resolveAppIdentity } from "@shared/app-identity";
import { remindersReady } from "@shared/session-reminders";
import type { Page } from "@/types";

export type AppHomeLayout = "stacked" | "overlay";
export type AppMenuStyle = "theme" | "glass" | "outline";
export type AppHeaderStyle = "app" | "site";
export type AppFooterStyle = "compact" | "full";
/** How the compact footer's folded contact & social links button looks: the links' own icons, stacked, or a "Contact" label. */
export type AppFooterLinks = "icons" | "contact";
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
  /** The compact footer's folded links button: icons = the first links' icons stacked · contact = a "Contact" label. */
  footerLinks: AppFooterLinks;
  /** Neon glow on visible page titles (any site). */
  titleGlow: boolean;
  /** Teams & scores plugin: team-styled sessions, the Teams section and the home scoreboard. */
  teams: boolean;
  /**
   * Teams & scores: hide the home scoreboard's point numbers. Every team shows "-"
   * and the order freezes at the real ranking it had when hiding took effect (it
   * stops reshuffling as live points come in), ready for a reveal. Only meaningful
   * with `teams` on. Set in Settings → App layout.
   */
  scoresHidden: boolean;
  /**
   * The image shown whole over the middle team card while `scoresHidden` (its "-"
   * stays on top). Empty when the points show or no image is set.
   */
  scoresHiddenImage: string;
  /**
   * The team order (ids, 1st first) the scoreboard keeps while `scoresHidden`, saved
   * when "Hide" was chosen. Empty when the points show or none was saved (then the
   * scoreboard freezes at its first render).
   */
  scoresHiddenOrder: readonly string[];
  /** My schedule plugin: session bookmarks and the share-to-Instagram story image. */
  mySchedule: boolean;
  /** App mode setting (Admin → App mode, on by default): phone-only "add to home screen" banner. */
  installBanner: boolean;
  /** Notifications plugin, live only with a valid published app backend AND push key: prompt, bell, popup. */
  notifications: boolean;
  /** QR code wristbands plugin, live only with a valid published app backend (/manage + profile pages). */
  wristbands: boolean;
  /** Accounts plugin, live only with a valid published app backend: optional attendee sign-in (email code or link). */
  accounts: boolean;
  /**
   * Session reminders (`remindersReady`, @shared/session-reminders): Notifications +
   * My schedule ready + a valid festival time zone (`app_timezone`). The app then
   * mirrors bookmarks to the backend and server.js reminds before bookmarked sessions
   * (the export's reminder plan reads the same rule).
   */
  reminders: boolean;
  /** The festival app backend the page was published with (null without a valid one). */
  backend: AppBackendPublic | null;
  /** The site's VAPID public key ("" until generated in Admin → App backend, or when not a valid P-256 key). */
  pushPublicKey: string;
  /** Installed-app name (manifest `name`), plain text (see @shared/app-identity). */
  name: string;
  /** Home-screen label (manifest `short_name`, iOS title): `app_short_name`, else `name`; ≤ 12 chars recommended. */
  shortName: string;
  /** Square app icon (≥ 512px) used for the home-screen / PWA icons. */
  icon?: string;
  /** Browser/OS chrome colour (a safe CSS colour); defaults to the page background colour. */
  themeColor: string;
  /** Launch (splash) screen background (manifest `background_color`); defaults to the page background. */
  splashColor: string;
}

const pick = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
  typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;

export function resolveAppConfig(page: Partial<Page>): AppConfig {
  const backend = appBackendFromPage(page);
  const pushPublicKey = isVapidPublicKey(page.app_push_public_key) ? page.app_push_public_key.trim() : "";
  // The plugin contract (server/shared/app-plugins.ts): `ready` = app mode + switch + needs met.
  const plugins = resolveAppPlugins(page, { backendOk: backend !== null, pushKeyOk: pushPublicKey !== "" });
  const identity = resolveAppIdentity(page);
  return {
    enabled: page.app_mode === true,
    homeLayout: pick(page.app_home_layout, ["stacked", "overlay"], "stacked"),
    menuStyle: pick(page.app_menu_style, ["theme", "glass", "outline"], "theme"),
    menuDepth: pick(page.app_menu_depth, ["all", "top"], "all"),
    headerStyle: pick(page.app_header_style, ["app", "site"], "app"),
    footerStyle: pick(page.app_footer_style, ["compact", "full"], "compact"),
    footerLinks: pick(page.app_footer_links, ["icons", "contact"], "icons"),
    titleGlow: page.app_title_glow === true,
    teams: plugins.teams.ready,
    scoresHidden: plugins.teams.ready && page.app_scores_hidden === true,
    scoresHiddenImage:
      plugins.teams.ready && page.app_scores_hidden === true && typeof page.app_scores_hidden_image === "string"
        ? page.app_scores_hidden_image.trim()
        : "",
    scoresHiddenOrder:
      plugins.teams.ready && page.app_scores_hidden === true && Array.isArray(page.app_scores_hidden_order)
        ? page.app_scores_hidden_order.filter((id): id is string => typeof id === "string" && id !== "")
        : [],
    mySchedule: plugins.my_schedule.ready,
    installBanner: page.app_mode === true && page.app_install_banner !== false,
    notifications: plugins.notifications.ready,
    wristbands: plugins.wristbands.ready,
    accounts: plugins.accounts.ready,
    reminders: remindersReady(plugins, page.app_timezone),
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
