/**
 * @file app-identity.ts
 * @description The installed app's identity — name, short name, colours, icon —
 * resolved ONCE for every surface that shows it:
 *  - `inApp`    → resolveAppConfig (src/lib/public/app-config.ts): the app's own UI
 *                 (header title, notifications, share eyebrow, install banner) and the
 *                 editor's App settings placeholders / colour-picker defaults;
 *  - `manifest` → resolvePwaConfig (server/worker/services/pwa-assets.ts):
 *                 manifest.webmanifest, the icons' fill and the sw.js push title;
 *  - `head`     → generateIndexHtml (server/worker/templates/scaffold.ts): the
 *                 `theme-color` meta and iOS `apple-mobile-web-app-title`.
 *
 * The three surfaces historically used different rules and this module keeps every
 * one of them byte-identical (behaviour-preserving refactor, Wave 1.2 of the
 * 2026-10-31 quality audit). Where they disagree the difference is an explicit field,
 * not a hidden copy — each is an open owner question:
 *  - name: in-app strips markup with `toPlainText` (tags, inline markdown, entities,
 *    whitespace); the manifest strips tags only; the head uses the raw title.
 *  - short name: manifest/in-app = `app_short_name`, else the name cut to 12 chars
 *    ("Bachata Beyo"); the iOS title = `app_short_name`, else `app_name`, else the raw
 *    title — never cut, and NOT trimmed (a blank `app_name` of spaces wins over the title).
 *  - theme colour: in-app = the raw stored value (or the raw page background);
 *    manifest = `toCssColor` with the default page colour as fallback for an invalid
 *    value and `#ffffff` as the background default; head = `toCssColor` falling back
 *    to the page background (default `25 33% 95%`).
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
  readonly app_icon?: unknown;
  readonly logo?: unknown;
  readonly app_theme_color?: unknown;
  readonly app_splash_color?: unknown;
  readonly color_background?: unknown;
}

export interface AppIdentity {
  /** The app's own UI and the editor (resolveAppConfig). */
  inApp: {
    /** `app_name`, else the title as plain text, else "App". */
    name: string;
    /** `app_short_name`, else `name` cut to 12 characters. */
    shortName: string;
    /** `app_icon`, trimmed; undefined when blank. */
    icon?: string;
    /** Raw stored `app_theme_color` (trimmed), else the raw page background; the editor's colour-picker default. */
    themeColor?: string;
    /** Raw stored `app_splash_color` (trimmed), else the raw page background. */
    splashColor?: string;
  };
  /** manifest.webmanifest + icons + the service worker's push title (resolvePwaConfig). */
  manifest: {
    /** `app_name`, else the title with HTML tags stripped, else "App". */
    name: string;
    /** Manifest `short_name`: `app_short_name`, else `name` cut to 12 characters. */
    shortName: string;
    /** Manifest `theme_color`: a safe CSS colour (invalid → the default page colour), else `backgroundColor`. */
    themeColor: string;
    /** The page background as a safe CSS colour (default `#ffffff`): the icons' fill. */
    backgroundColor: string;
    /** Manifest `background_color` (launch screen): a safe CSS colour, else `backgroundColor`. */
    splashColor: string;
    /** The icon source: `app_icon`, else the site logo. */
    iconRef?: string;
  };
  /** index.html <head> (generateIndexHtml). */
  head: {
    /** `<meta name="theme-color">` in app mode: safe `app_theme_color`, else the document background. */
    themeColor: string;
    /** `<meta name="apple-mobile-web-app-title">`: `app_short_name`, else `app_name`, else the title ("Website"); raw, uncut. */
    iosTitle: string;
  };
}

/** Trimmed string, "" for anything else (resolveAppConfig / resolvePwaConfig reads). */
const trimmed = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
/** The export head's reader: strings untouched, numbers/booleans stringified, else `fallback`. */
const headStr = (v: unknown, fallback = ""): string => {
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  return fallback;
};
const stripTags = (v: string): string => v.replace(/<[^>]*>/g, "").trim();

export function resolveAppIdentity(page: AppIdentityPage): AppIdentity {
  // In-app (resolveAppConfig).
  const name = trimmed(page.app_name) || toPlainText(typeof page.title === "string" ? page.title : "").trim() || "App";
  const rawBackground = typeof page.color_background === "string" && page.color_background ? page.color_background : undefined;

  // Manifest (resolvePwaConfig).
  const manifestName = trimmed(page.app_name) || stripTags(trimmed(page.title)) || "App";
  const background = toCssColor(trimmed(page.color_background), "#ffffff");

  // index.html head (generateIndexHtml).
  const headBackground = toCssColor(headStr(page.color_background, "25 33% 95%"));
  const headTheme = headStr(page.app_theme_color);

  return {
    inApp: {
      name,
      shortName: trimmed(page.app_short_name) || name.slice(0, 12),
      icon: trimmed(page.app_icon) || undefined,
      themeColor: trimmed(page.app_theme_color) || rawBackground,
      splashColor: trimmed(page.app_splash_color) || rawBackground,
    },
    manifest: {
      name: manifestName,
      shortName: trimmed(page.app_short_name) || manifestName.slice(0, 12),
      themeColor: trimmed(page.app_theme_color) ? toCssColor(trimmed(page.app_theme_color)) : background,
      backgroundColor: background,
      splashColor: trimmed(page.app_splash_color) ? toCssColor(trimmed(page.app_splash_color), background) : background,
      iconRef: trimmed(page.app_icon) || trimmed(page.logo) || undefined,
    },
    head: {
      themeColor: headTheme ? toCssColor(headTheme, headBackground) : headBackground,
      iosTitle: headStr(page.app_short_name) || headStr(page.app_name) || headStr(page.title, "Website"),
    },
  };
}
