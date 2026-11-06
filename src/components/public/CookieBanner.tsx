/**
 * @file CookieBanner.tsx
 * @description First-visit cookie consent banner for the published site. Offers two choices:
 * **Accept all** (grants analytics + marketing) or **Necessary only** (declines both). PostHog
 * runs cookieless/anonymous (or, in consent-first mode, holds capture) until the visitor
 * accepts; the Meta Pixel loads only on "Accept all". The banner renders only when a tracker is
 * present on the page — PostHog (`getPosthog()`) or the Meta Pixel (`isMetaPixelConfigured()`) —
 * and no still-valid decision exists, so it never shows in the editor preview, for returning
 * visitors, or before a decision has aged past the consent TTL. Granular per-category control
 * stays in the footer "Manage Cookies" dialog. Copy is rendered in the page's current language.
 * It sits above the visible part of the compact app footer (app-footer-offset) and goes first
 * among the bottom-edge cards: the app's install banner and notifications prompt wait while it
 * is showing (install-banner-state).
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { Cookie } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { APP_Z } from "@/components/public/app-layers";
import { APP_FOOTER_OFFSET_BOTTOM } from "@/components/public/app-footer-offset";
import { setCookieBannerShowing } from "@/lib/public/install-banner-state";
import { t } from "@/lib/public/ui-strings";
import { resolveFooterTextColors } from "@/lib/public/color-contrast";
import {
  type CookiePreferences,
  getPosthog,
  saveCookiePreferences,
  markBannerSeen,
  shouldShowBanner,
  applyPosthogConsent,
} from "@/lib/cookie-consent";
import { isMetaPixelConfigured, applyMetaPixelConsent } from "@/lib/meta-pixel";
import { isGoogleTagsConfigured, applyGoogleTagsConsent } from "@/lib/google-tags";
import { initWhatsappLinkTracking } from "@/lib/public/whatsapp-link-tracker";

interface CookieBannerProps {
  effectiveColorPrimary: string;
  effectiveColorFooterBg: string;
  effectiveColorBorder: string;
  effectiveColorText: string;
  effectiveColorSecondaryText: string;
  /** Text color for the primary "Accept all" button — the dedicated button-text token
   * (mirrors CTA buttons), so it stays readable on the primary background. */
  effectiveColorButtonText: string;
  /** Optional link to the site's privacy / cookie policy, shown alongside the notice. */
  privacyPolicyUrl?: string;
  /** Optional owner override for the notice body; falls back to the built-in localized copy. */
  bannerText?: string;
  /** Explicit owner-chosen footer text color (`page.color_footer_text`); mirrors the footer. */
  footerTextOverride?: string;
}

export function CookieBanner({
  effectiveColorPrimary,
  effectiveColorFooterBg,
  effectiveColorBorder,
  effectiveColorText,
  effectiveColorSecondaryText,
  effectiveColorButtonText,
  privacyPolicyUrl,
  bannerText,
  footerTextOverride,
}: CookieBannerProps) {
  const [isVisible, setIsVisible] = useState(false);
  const lang = usePublicLanguageCode();
  const regionRef = useRef<HTMLDivElement>(null);

  // Record a decision for both trackers, remember the banner was shown, and reconcile the
  // running trackers to the new choice.
  const decide = useCallback((analytics: boolean, marketing: boolean) => {
    const now = new Date().toISOString();
    const prefs: CookiePreferences = { essential: true, analytics, marketing, savedAt: now };
    saveCookiePreferences(prefs);
    markBannerSeen(now);
    applyPosthogConsent();
    applyMetaPixelConsent();
    applyGoogleTagsConsent();
    setIsVisible(false);
  }, []);

  const acceptAll = useCallback(() => { decide(true, true); }, [decide]);
  // Escape / "Necessary only" declines both — a safe, recorded reject that stops the re-prompt.
  const necessaryOnly = useCallback(() => { decide(false, false); }, [decide]);

  // Install the global hand-written-`wa.me` link tracker on every public surface (this
  // banner mounts on landing pages via PageChrome and directly on Blog/BlogPost). It is
  // idempotent and consent-safe, so it runs independent of whether a tag is configured.
  useEffect(() => { initWhatsappLinkTracking(); }, []);

  useEffect(() => {
    // Only meaningful on the exported site (a tracker is present). Reconcile any existing
    // decision, then show the banner to undecided visitors (or once consent has expired).
    if (!getPosthog() && !isMetaPixelConfigured() && !isGoogleTagsConfigured()) return;
    applyPosthogConsent();
    applyMetaPixelConsent();
    applyGoogleTagsConsent();
    if (shouldShowBanner()) {
      setIsVisible(true);
    }
  }, []);

  // Move keyboard focus to the notice when it appears, and let Escape decline (Necessary only),
  // so keyboard users can act on the banner without hunting for it.
  useEffect(() => {
    if (!isVisible) return;
    regionRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") necessaryOnly();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => { document.removeEventListener("keydown", onKeyDown); };
  }, [isVisible, necessaryOnly]);

  // The app's other bottom cards (install banner, notifications prompt) wait while this shows.
  useEffect(() => {
    setCookieBannerShowing(isVisible);
    return () => { setCookieBannerShowing(false); };
  }, [isVisible]);

  if (!isVisible) return null;

  // The banner sits on the footer background, so derive its text color the same
  // way the footer does (auto-contrast on dark backgrounds, explicit override
  // wins) — otherwise the grey `secondaryText` token reads low-contrast on the
  // common dark-footer theme while the footer beneath it turns white.
  const { body: bodyColor } = resolveFooterTextColors({
    footerBg: effectiveColorFooterBg,
    override: footerTextOverride,
    text: effectiveColorText,
    secondaryText: effectiveColorSecondaryText,
    link: effectiveColorPrimary,
    primary: effectiveColorPrimary,
  });

  return (
    <div
      ref={regionRef}
      role="region"
      aria-label={t("chromeCookieNotice", lang)}
      tabIndex={-1}
      className={`fixed left-0 right-0 ${APP_Z.edge} border-t p-4 shadow-lg outline-none`}
      style={{ bottom: APP_FOOTER_OFFSET_BOTTOM, backgroundColor: effectiveColorFooterBg, borderTopColor: effectiveColorBorder }}
    >
      <div className="mx-auto flex max-w-4xl flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2">
          <Cookie className="mt-0.5 h-5 w-5 shrink-0" style={{ color: effectiveColorPrimary }} />
          <p className="text-sm" style={{ color: bodyColor }}>
            {bannerText || t("cookieNotice", lang)}
            {privacyPolicyUrl && (
              <>
                {" "}
                <a
                  href={privacyPolicyUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline"
                  style={{ color: effectiveColorPrimary }}
                >
                  {t("cookiePolicy", lang)}
                </a>
              </>
            )}
          </p>
        </div>
        <div className="flex shrink-0 gap-2 self-end sm:self-auto">
          <Button
            variant="outline"
            onClick={necessaryOnly}
            style={{
              borderColor: effectiveColorBorder,
              color: bodyColor,
              backgroundColor: "transparent",
            }}
          >
            {t("cookieNecessaryOnly", lang)}
          </Button>
          <Button
            onClick={acceptAll}
            style={{ backgroundColor: effectiveColorPrimary, color: effectiveColorButtonText }}
          >
            {t("cookieAcceptAll", lang)}
          </Button>
        </div>
      </div>
    </div>
  );
}
