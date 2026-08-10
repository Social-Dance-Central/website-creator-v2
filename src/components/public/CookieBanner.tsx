/**
 * @file CookieBanner.tsx
 * @description First-visit cookie notice for the published site. Its exact role depends on the
 * page's analytics consent mode: in the default "cookieless" posture PostHog is already
 * capturing anonymously and Accept upgrades to cookie-based tracking; in "consent-first" mode
 * PostHog captures nothing until Accept. Either way, Dismiss keeps things anonymous. The banner
 * only renders when PostHog is present (⇒ exported site with analytics enabled) and no
 * still-valid decision exists — so it never shows in the editor preview or for visitors who
 * decided within the consent TTL. Copy is rendered in the page's current language.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { Cookie } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { t } from "@/lib/public/ui-strings";
import {
  type CookiePreferences,
  getPosthog,
  saveCookiePreferences,
  markBannerSeen,
  shouldShowBanner,
  applyPosthogConsent,
} from "@/lib/cookie-consent";

interface CookieBannerProps {
  effectiveColorPrimary: string;
  effectiveColorFooterBg: string;
  effectiveColorBorder: string;
  effectiveColorText: string;
  effectiveColorSecondaryText: string;
  /** Optional link to the site's privacy / cookie policy, shown alongside the notice. */
  privacyPolicyUrl?: string;
  /** Optional owner override for the notice body; falls back to the built-in localized copy. */
  bannerText?: string;
}

export function CookieBanner({
  effectiveColorPrimary,
  effectiveColorFooterBg,
  effectiveColorBorder,
  effectiveColorText,
  effectiveColorSecondaryText,
  privacyPolicyUrl,
  bannerText,
}: CookieBannerProps) {
  const [isVisible, setIsVisible] = useState(false);
  const lang = usePublicLanguageCode();
  const regionRef = useRef<HTMLDivElement>(null);

  const handleAccept = useCallback(() => {
    const now = new Date().toISOString();
    const prefs: CookiePreferences = {
      essential: true,
      analytics: true,
      marketing: false,
      savedAt: now,
    };
    saveCookiePreferences(prefs);
    markBannerSeen(now);
    applyPosthogConsent();
    setIsVisible(false);
  }, []);

  const handleDismiss = useCallback(() => {
    // Keep anonymous (cookieless) analytics; just remember the banner was shown.
    markBannerSeen(new Date().toISOString());
    setIsVisible(false);
  }, []);

  useEffect(() => {
    // Only meaningful on the exported site (PostHog present). Reconcile any existing
    // decision, then show the banner only to undecided visitors (or once consent has expired).
    if (!getPosthog()) return;
    applyPosthogConsent();
    if (shouldShowBanner()) {
      setIsVisible(true);
    }
  }, []);

  // Move keyboard focus to the notice when it appears, and let Escape dismiss it, so keyboard
  // users can act on (or clear) the banner without hunting for it.
  useEffect(() => {
    if (!isVisible) return;
    regionRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") handleDismiss();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => { document.removeEventListener("keydown", onKeyDown); };
  }, [isVisible, handleDismiss]);

  if (!isVisible) return null;

  return (
    <div
      ref={regionRef}
      role="region"
      aria-label="Cookie notice"
      tabIndex={-1}
      className="fixed bottom-0 left-0 right-0 z-50 border-t p-4 shadow-lg outline-none"
      style={{ backgroundColor: effectiveColorFooterBg, borderTopColor: effectiveColorBorder }}
    >
      <div className="mx-auto flex max-w-4xl flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2">
          <Cookie className="mt-0.5 h-5 w-5 shrink-0" style={{ color: effectiveColorPrimary }} />
          <p className="text-sm" style={{ color: effectiveColorSecondaryText }}>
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
            onClick={handleDismiss}
            style={{
              borderColor: effectiveColorBorder,
              color: effectiveColorSecondaryText,
              backgroundColor: "transparent",
            }}
          >
            {t("cookieDismiss", lang)}
          </Button>
          <Button
            onClick={handleAccept}
            style={{ backgroundColor: effectiveColorPrimary, color: effectiveColorText }}
          >
            {t("cookieAccept", lang)}
          </Button>
        </div>
      </div>
    </div>
  );
}
