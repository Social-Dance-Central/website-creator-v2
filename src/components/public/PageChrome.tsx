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
 * reaches it through SectionPagePreview (it only owns the route's data lifecycle).
 */

import { Suspense, type ReactNode } from "react";
import type { EffectiveColors, Page, Section, StyleSettings } from "@/types";
import { toCSS } from "@/lib/colors";
import { buildThemeVars } from "@/lib/public/theme-vars";
import { TITLE_GLOW_SHADOW } from "@/lib/public/festival-style";
import { NavigationHeader } from "./navigation/NavigationHeader";
import { buildNavbarProps } from "@/lib/public/navbar-config";
import { isHeroEffectivelyVisible } from "@/lib/public/hero-visibility";
import { FooterSection } from "./FooterSection";
import { AppFooter } from "./AppFooter";
import { AppHeader } from "./navigation/AppHeader";
import { HeaderActionsSlotProvider } from "./navigation/header-actions-slot";
import { AppFooterSlotProvider } from "./app-footer-slot";
import { lazyWithReload } from "@/lib/lazy-with-reload";
import { OptionalChromeBoundary } from "./OptionalChromeBoundary";
import { dropLoginLinkHandoff } from "@/lib/public/login-link-handoff";
import { CookieConsent } from "./CookieConsent";
import { SelectLayerProvider } from "@/components/ui/select-layer";
import { APP_Z } from "./app-layers";
import { CookieBanner } from "./CookieBanner";
import { PreviewNavProvider, type PreviewNavigate } from "./PreviewNavContext";
import { PublicLanguageProvider } from "./PublicLanguageContext";
import { SiteBaseUrlProvider } from "./SiteBaseUrlContext";
import { AppConfigProvider, useAppConfig } from "./AppConfigContext";
import type { LanguageSwitcherSlots } from "./navigation/language-switcher-slots";

/** App-mode-only chrome (install banner, Notifications + Accounts plugins, the preview's still
 *  bell / account button): its own chunk, requested only by app-mode pages (AppPluginChrome). */
const AppPluginChrome = lazyWithReload(() => import("./AppPluginChrome").then((m) => ({ default: m.AppPluginChrome })));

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
  // The page's app config, resolved once and shared with every section below (AppConfigContext).
  const appConfig = useAppConfig(page);
  const app = appConfig.app;
  const isApp = app.enabled && appScreen !== undefined;
  const useAppHeader = isApp && appScreen === "subpage" && app.headerStyle === "app";
  const useCompactFooter = isApp && app.footerStyle === "compact";
  return (
    <PreviewNavProvider value={previewNavValue}>
    <SiteBaseUrlProvider value={page.canonical_url ?? null}>
    <AppConfigProvider value={appConfig}>
    <PublicLanguageProvider value={currentLanguage}>
    {/* The site's select popups (schedule filters, form fields) open above the app banners and dialogs. */}
    <SelectLayerProvider value={APP_Z.popup}>
    {/* Generic header actions slot: sections/plugins may portal controls into the app header. */}
    <HeaderActionsSlotProvider available={!hideNav && useAppHeader}>
    {/* Compact app footer's actions slot (the notifications bell): the app home with
        the compact footer, rendered below or — overlay home — by PublicLanding. */}
    <AppFooterSlotProvider available={useCompactFooter && appScreen === "home"}>
    <div
      // Portalled UI (e.g. the Schedule session popup) mounts inside this element
      // so it inherits the theme variables and fonts below.
      data-theme-root
      // A full-height column whose <main> grows, so a short page (a lone form, an
      // empty sub-page) keeps its footer at the bottom of the screen instead of
      // leaving a band of bare page background under it.
      className="min-h-screen flex flex-col"
      style={{
        overflowX: "clip",
        backgroundColor: toCSS(colors.background),
        // A fixed hero background renders at `-z-10`. Without a stacking context here
        // that negative layer would paint BEHIND this div's own opaque page background
        // (the page color sits above it in the root paint order) and never show. Making
        // the themed root a stacking context (`isolation: isolate`) re-roots the `-z-10`
        // layer INSIDE it, so it paints above the page background and shows through any
        // transparent ("Default") sections scrolling over it. Only opt in when a fixed
        // hero exists, to keep the z-index scope unchanged for every other page.
        ...((page.hero_background_fixed ?? false) ? { isolation: "isolate" as const } : {}),
        color: toCSS(colors.text),
        // Theme CSS variables — shared across the three renderers via buildThemeVars
        // so they can't drift apart.
        ...buildThemeVars(colors, {
          borderRadius: getBorderRadiusValue(),
          shadow: getShadowValue(),
          fontHeading: styleSettings.fontHeading,
        }),
        fontFamily: `'${styleSettings.fontBody}', system-ui, sans-serif`,
        // The app's sheet and announcement titles glow like the page titles (Title glow).
        "--app-title-glow": app.titleGlow ? TITLE_GLOW_SHADOW : "none",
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

      <main className="grow">{mainChildren}</main>

      {afterMain}

      {floatingCta}

      {langSlots.floatingNode}

      {/* App-mode-only chrome (install banner, Notifications + Accounts plugins, the preview's still bell and
          account button) lives in one lazy chunk that plain websites never request. The export prerender awaits
          the boundary, so the prerendered HTML is unchanged; on the client the HTML stays until the chunk loads. */}
      {app.enabled && (
        <OptionalChromeBoundary name="app chrome" onError={dropLoginLinkHandoff}>
          <Suspense fallback={null}>
            <AppPluginChrome page={page} app={app} isPreview={isPreview} isApp={isApp} appScreen={appScreen} useCompactFooter={useCompactFooter} />
          </Suspense>
        </OptionalChromeBoundary>
      )}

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
    </SelectLayerProvider>
    </PublicLanguageProvider>
    </AppConfigProvider>
    </SiteBaseUrlProvider>
    </PreviewNavProvider>
  );
}
