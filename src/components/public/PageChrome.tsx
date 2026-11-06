/**
 * @file PageChrome.tsx
 * @description The shared outer shell for the public page renderers — the parts
 * that were byte-identical across PublicLanding (home) and SectionPagePreview
 * (sub-page): the provider stack, the `buildThemeVars` themed root `<div>`, the
 * NavigationHeader, the single `<main>`, the FooterSection, and the cookie
 * consent/banner block. The per-renderer body and CTA placement stay with the
 * host via slots so the emitted DOM is byte-identical (the ssg-prerender snapshot
 * asserts exactly one `<main>` + the ordered section ids).
 *
 * What the host still owns (as slots / flags), because it genuinely diverges:
 *  - `previewNavValue` — PublicLanding guards it on isPreview
 *    (`isPreview ? (onPreviewNavigate ?? null) : null`); SectionPagePreview does
 *    NOT (`onPreviewNavigate ?? null`). Passed verbatim — a non-null value on a
 *    PUBLISHED page would wrongly enable preview navigation.
 *  - `mainChildren` — the body inside `<main>` (hero / sr-only h1 / section blocks
 *    / the home page's inside-`<main>` bottom CTA).
 *  - `afterMain` — rendered after `</main>` (the sub-page's SIBLING bottom CTA;
 *    the home page renders its bottom CTA inside `<main>` and passes none).
 *  - `floatingCta` — the floating CTA element (host builds it with its own gating).
 *  - `hideNav` / `hideFooter` — sub-pages can hide the shared nav/footer.
 *
 * Chrome-free / site-theme only: this renders inside the preview iframe and ships
 * to exports, so it reads site tokens, never `--chrome-*`. src/pages/SectionPage.tsx
 * deliberately does NOT use this shell (different provider set/order, `<main>`
 * className, SEO hooks, and data lifecycle).
 */

import type { ReactNode } from "react";
import type { EffectiveColors, Page, Section, StyleSettings } from "@/types";
import { toCSS } from "@/lib/colors";
import { buildThemeVars } from "@/lib/public/theme-vars";
import { NavigationHeader } from "./navigation/NavigationHeader";
import { buildNavbarProps } from "@/lib/public/navbar-config";
import { isHeroEffectivelyVisible } from "@/lib/public/hero-visibility";
import { FooterSection } from "./FooterSection";
import { AppFooter } from "./AppFooter";
import { AppHeader } from "./navigation/AppHeader";
import { AppInstallBanner } from "./AppInstallBanner";
import { AppNotifications } from "./notifications/AppNotifications";
import { NotificationBell, PREVIEW_PUSH } from "./notifications/NotificationBell";
import { AppAccount } from "./account/AppAccount";
import { AccountButton } from "./account/AccountButton";
import { HeaderActionsSlotProvider } from "./navigation/header-actions-slot";
import { AppFooterSlotProvider } from "./app-footer-slot";
import { resolveAppConfig } from "@/lib/public/app-config";
import { CookieConsent } from "./CookieConsent";
import { CookieBanner } from "./CookieBanner";
import { PreviewNavProvider, type PreviewNavigate } from "./PreviewNavContext";
import { PublicLanguageProvider } from "./PublicLanguageContext";
import { SiteBaseUrlProvider } from "./SiteBaseUrlContext";
import type { LanguageSwitcherSlots } from "./navigation/language-switcher-slots";

export interface PageChromeProps {
  page: Page;
  colors: EffectiveColors;
  styleSettings: StyleSettings;
  /** Nav source: all visible sections (incl. page nodes) for NavigationHeader. */
  allVisibleSections: Section[];
  currentLanguage: string;
  isPreview: boolean;
  onPreviewNavigate?: (slug: string | null) => void;
  /** PreviewNav context value, passed verbatim (see file header — security-relevant). */
  previewNavValue: PreviewNavigate | null;
  langSlots: LanguageSwitcherSlots;
  getBorderRadiusValue: () => string;
  getShadowValue: () => string;
  hideNav?: boolean;
  hideFooter?: boolean;
  /** Body inside the single `<main>`. */
  mainChildren: ReactNode;
  /** Rendered after `</main>`, before the floating CTA (sub-page sibling bottom CTA). */
  afterMain?: ReactNode;
  /** The floating CTA element (or a falsy value to render nothing). */
  floatingCta?: ReactNode;
  /** Whether the first content section renders flush under the navbar (no top
   *  band). When true the navbar's bottom border is dropped to avoid a seam line.
   *  Defaults to "the built-in hero is not effectively visible" (home page);
   *  sub-pages pass `true` explicitly (their first section is always flush). */
  firstSectionFlush?: boolean;
  /** Which app screen this is when the site is in app mode (ignored otherwise):
   *  "home" (the pages menu) or "subpage". Selects the app header / compact footer
   *  per Settings → App (resolveAppConfig). */
  appScreen?: "home" | "subpage";
  /** Sub-pages: slug of the parent page the app-style header's back button opens
   *  (null = home). */
  backSlug?: string | null;
}

export function PageChrome({
  page,
  colors,
  styleSettings,
  allVisibleSections,
  currentLanguage,
  isPreview,
  onPreviewNavigate,
  previewNavValue,
  langSlots,
  getBorderRadiusValue,
  getShadowValue,
  hideNav = false,
  hideFooter = false,
  mainChildren,
  afterMain,
  floatingCta,
  firstSectionFlush = !isHeroEffectivelyVisible(page),
  appScreen,
  backSlug = null,
}: PageChromeProps) {
  // App mode: sub-pages get the app header (back + centred logo) instead of the
  // navbar, and the compact footer replaces the full one (home only — app
  // sub-pages show no footer). Websites are unaffected.
  const app = resolveAppConfig(page);
  const isApp = app.enabled && appScreen !== undefined;
  const useAppHeader = isApp && appScreen === "subpage" && app.headerStyle === "app";
  const useCompactFooter = isApp && app.footerStyle === "compact";
  return (
    <PreviewNavProvider value={previewNavValue}>
    <SiteBaseUrlProvider value={page.canonical_url ?? null}>
    <PublicLanguageProvider value={currentLanguage}>
    {/* Generic header actions slot: sections/plugins may portal controls into the app header. */}
    <HeaderActionsSlotProvider available={!hideNav && useAppHeader}>
    {/* Compact app footer's actions slot (the notifications bell): the app home with
        the compact footer, rendered below or — overlay home — by PublicLanding. */}
    <AppFooterSlotProvider available={useCompactFooter && appScreen === "home"}>
    <div
      // Portalled UI (e.g. the Schedule session popup) mounts inside this element
      // so it inherits the theme variables and fonts below.
      data-theme-root
      className="min-h-screen"
      style={{
        overflowX: "clip",
        backgroundColor: toCSS(colors.background),
        color: toCSS(colors.text),
        // Theme CSS variables — shared across the three renderers via buildThemeVars
        // so they can't drift apart.
        ...buildThemeVars(colors, {
          borderRadius: getBorderRadiusValue(),
          shadow: getShadowValue(),
          fontHeading: styleSettings.fontHeading,
        }),
        fontFamily: `'${styleSettings.fontBody}', system-ui, sans-serif`,
      } as React.CSSProperties}
    >
      {!hideNav && useAppHeader && (
        <AppHeader
          logo={colors.logo}
          logoAlt={page.logo_alt}
          title={app.name}
          backSlug={backSlug}
          backgroundColor={toCSS(colors.nav)}
          textColor={toCSS(colors.navText)}
          isPreview={isPreview}
          onPreviewNavigate={onPreviewNavigate}
        />
      )}
      {!hideNav && !useAppHeader && (
        <NavigationHeader
          logo={colors.logo}
          logoAlt={page.logo_alt}
          sections={allVisibleSections}
          backgroundColor={toCSS(colors.nav)}
          textColor={toCSS(colors.navText)}
          primaryColor={toCSS(colors.primary)}
          showHomeNavLink={page.show_home_nav_link === true}
          homeNavLabel={page.home_nav_label}
          {...buildNavbarProps(page)}
          {...(langSlots.navbarProps ?? {})}
          {/* First section flush under the navbar → drop the navbar's bottom
              border to avoid a seam line between them. */
          ...(firstSectionFlush ? { navShowBorder: false } : {})}
          isPreview={isPreview}
          onPreviewNavigate={onPreviewNavigate}
        />
      )}

      <main>{mainChildren}</main>

      {afterMain}

      {floatingCta}

      {langSlots.floatingNode}

      {/* Install banner (App mode setting): phones only, decided after mount; never in the editor preview. */}
      {!isPreview && app.enabled && app.installBanner && <AppInstallBanner appName={app.shortName} />}

      {/* Notifications plugin: first-visit prompt, home bell and announcement popup; never in the editor preview,
          which only draws the bell, still, where the attendee will see it. */}
      {!isPreview && isApp && app.notifications && app.backend && (
        <AppNotifications backend={app.backend} publicKey={app.pushPublicKey} appName={app.name} home={appScreen === "home"} reminders={app.reminders} page={page} accounts={app.accounts} />
      )}
      {isPreview && isApp && app.notifications && appScreen === "home" && <NotificationBell push={PREVIEW_PUSH} />}

      {/* Accounts plugin: optional attendee sign-in (button on the home, sheet, sign-in links); the preview draws the button, still. */}
      {!isPreview && isApp && app.accounts && app.backend && (
        <AppAccount backend={app.backend} home={appScreen === "home"} syncBookmarks={!app.notifications} besideBell={app.notifications && !useCompactFooter} />
      )}
      {isPreview && isApp && app.accounts && appScreen === "home" && <AccountButton account={null} besideBell={app.notifications && !useCompactFooter} />}

      {!hideFooter && useCompactFooter && appScreen === "home" && <AppFooter page={page} />}
      {!hideFooter && !useCompactFooter && (
        <FooterSection
          page={page}
          languageSwitcher={langSlots.footerNode}
          effectiveColorFooterBg={toCSS(colors.footerBg)}
          effectiveColorBorder={toCSS(colors.border)}
          effectiveColorSecondaryText={toCSS(colors.secondaryText)}
          effectiveColorLink={toCSS(colors.link)}
          effectiveColorPrimary={toCSS(colors.primary)}
          effectiveColorText={toCSS(colors.text)}
          fontHeading={styleSettings.fontHeading}
          isPreview={isPreview}
          onPreviewNavigate={onPreviewNavigate}
        />
      )}

      {/* Consent UI ships only when a tracker does — no tracker, nothing to consent to — and
          never in the editor preview: no real tracker runs there, and mounting the consent
          dialog in the live-preview tree makes it re-render on every edit for no benefit. */}
      {!isPreview &&
        (page.posthog_enabled === true || page.meta_pixel_enabled === true || page.google_tags_enabled === true) &&
        page.cookie_consent_enabled !== false && (
        <>
          <CookieConsent
            effectiveColorPrimary={toCSS(colors.primary)}
            effectiveColorFooterBg={toCSS(colors.footerBg)}
            effectiveColorBorder={toCSS(colors.border)}
            effectiveColorText={toCSS(colors.text)}
            effectiveColorSecondaryText={toCSS(colors.secondaryText)}
            effectiveColorButtonText={toCSS(colors.buttonText)}
            footerTextOverride={page.color_footer_text}
            privacyPolicyUrl={page.privacy_policy_url}
            analyticsEnabled={page.posthog_enabled === true}
            marketingEnabled={page.meta_pixel_enabled === true || page.google_tags_enabled === true}
          />
          <CookieBanner
            effectiveColorPrimary={toCSS(colors.primary)}
            effectiveColorFooterBg={toCSS(colors.footerBg)}
            effectiveColorBorder={toCSS(colors.border)}
            effectiveColorText={toCSS(colors.text)}
            effectiveColorSecondaryText={toCSS(colors.secondaryText)}
            effectiveColorButtonText={toCSS(colors.buttonText)}
            footerTextOverride={page.color_footer_text}
            privacyPolicyUrl={page.privacy_policy_url}
            bannerText={page.cookie_banner_text}
          />
        </>
      )}
    </div>
    </AppFooterSlotProvider>
    </HeaderActionsSlotProvider>
    </PublicLanguageProvider>
    </SiteBaseUrlProvider>
    </PreviewNavProvider>
  );
}
