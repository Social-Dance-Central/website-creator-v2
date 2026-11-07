/**
 * @file app-identity.ts
 * @description The installed app's identity — name, short name, colours, icon —
 * resolved ONCE, by ONE rule, for every surface that shows it:
 *  - resolveAppConfig (src/lib/public/app-config.ts): the app's own UI (header title,
 *    notifications, share eyebrow, install banner) and the editor's App settings
 *    placeholders / colour-picker defaults;
 *  - resolvePwaConfig (server/worker/services/pwa-assets.ts): manifest.webmanifest,
 *    the icons' fill and the sw.js push title;
 *  - generateIndexHtml (server/worker/templates/scaffold.ts): the app-mode
 *    `theme-color` meta and the iOS `apple-mobile-web-app-title`;
 *  - profilePageConfig (scaffold.ts): the wristband profile page's site name;
 *  - buildReminderPlan (server/shared/reminder-plan.ts): the reminder title
 *    of a session without one.
 *
 * The rules (owner decisions of 2026-11-01, Q7–Q10 of the Wave 1 refactor, #624):
 *  - Every name is PLAIN TEXT (`toPlainText`: tags, inline markdown and entities
 *    stripped, whitespace collapsed) and trimmed; a value that is blank after that is
 *    ignored and the next candidate is used.
 *  - name       = `app_name` || page title || "App".
 *  - short name = `app_short_name` || name — never cut (the manifest `short_name`,
 *    the iOS home-screen title and the in-app short name are the same string).
 *  - staff name = `app_manage_name` || "<short name> Staff" — the second installed app,
 *    the organizer screen (/manage, QR code wristbands plugin), see pwa-assets.ts.
 *  - Colours go through `toCssColor` (a safe CSS colour or nothing; a legacy bare
 *    HSL triplet becomes `hsl(…)`); "page background" = the validated
 *    `color_background`:
 *      theme colour  = `app_theme_color`  || page background || `hsl(25 33% 95%)`
 *                      (the editor's default page background);
 *      splash colour = `app_splash_color` || page background || `#ffffff`;
 *      icon fill     = page background || `#ffffff`.
 *
 * Pure and browser-safe (the editor and exported sites ship it, see
 * EXPORT_MANIFEST.sharedRegistryFiles).
 */
import { toCssColor } from "./css-color.js";
import { toPlainText } from "./plain-text.js";

/** The page fields the identity reads (values are type-checked here). */
export interface AppIdentityPage {
  readonly title?: unknown;
  readonly app_name?: unknown;
  readonly app_short_name?: unknown;
  readonly app_manage_name?: unknown;
  readonly app_icon?: unknown;
  readonly logo?: unknown;
  readonly app_theme_color?: unknown;
  readonly app_splash_color?: unknown;
  readonly color_background?: unknown;
}

export interface AppIdentity {
  /** Installed-app name (manifest `name`, the in-app title, notifications): `app_name`, else the title, else "App". */
  name: string;
  /** Home-screen label (manifest `short_name`, iOS `apple-mobile-web-app-title`): `app_short_name`, else `name`. */
  shortName: string;
  /** The organizer screen's installed app (/manage): name and home-screen label. `app_manage_name`, else "<shortName> Staff". */
  manageName: string;
  /** `app_icon`, trimmed; undefined when blank. */
  icon?: string;
  /** The home-screen icon source: `app_icon`, else the site logo. */
  iconRef?: string;
  /** Browser / OS chrome colour (manifest `theme_color`, the app-mode `theme-color` meta). */
  themeColor: string;
  /** Launch (splash) screen (manifest `background_color`). */
  splashColor: string;
  /** The icons' fill (maskable safe zone, flattened iOS icon): the page background. */
  backgroundColor: string;
}

/** The theme colour without an app theme colour or a valid page background: the editor's default page background. */
export const DEFAULT_APP_THEME_COLOR = "hsl(25 33% 95%)";
/** The splash colour and icon fill without a valid page background. */
export const DEFAULT_APP_BACKGROUND_COLOR = "#ffffff";

/** A name candidate as plain, trimmed text ("" for non-strings and blank values). */
const plain = (v: unknown): string => (typeof v === "string" ? toPlainText(v) : "");
/** A colour candidate as a safe CSS colour ("" when blank or invalid). */
const color = (v: unknown): string => (typeof v === "string" ? toCssColor(v, "") : "");
/** A URL candidate (icon, logo), trimmed ("" for non-strings). */
const trimmed = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

export function resolveAppIdentity(page: AppIdentityPage): AppIdentity {
  const name = plain(page.app_name) || plain(page.title) || "App";
  const shortName = plain(page.app_short_name) || name;
  const pageBackground = color(page.color_background);
  return {
    name,
    shortName,
    manageName: plain(page.app_manage_name) || `${shortName} Staff`,
    icon: trimmed(page.app_icon) || undefined,
    iconRef: trimmed(page.app_icon) || trimmed(page.logo) || undefined,
    themeColor: color(page.app_theme_color) || pageBackground || DEFAULT_APP_THEME_COLOR,
    splashColor: color(page.app_splash_color) || pageBackground || DEFAULT_APP_BACKGROUND_COLOR,
    backgroundColor: pageBackground || DEFAULT_APP_BACKGROUND_COLOR,
  };
}
