/**
 * @file CookieBanner.tsx
 * @description First-visit cookie consent banner for the published site. Offers two choices:
 * **Accept all** (grants analytics + marketing) or **Necessary only** (declines both). PostHog runs
 * cookieless/anonymous until the visitor accepts; the Meta Pixel loads only on "Accept all". The
 * banner renders only when a tracker is present on the page — PostHog (`getPosthog()`) or the Meta
 * Pixel (`isMetaPixelConfigured()`) — and no prior decision exists, so it never shows in the editor
 * preview or for returning visitors. Granular control stays in the footer "Manage Cookies" dialog.
 */

import { useEffect, useState } from "react";
import { Cookie } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  type CookiePreferences,
  getPosthog,
  getCookiePreferences,
  saveCookiePreferences,
  hasBannerBeenSeen,
  markBannerSeen,
  applyPosthogConsent,
} from "@/lib/cookie-consent";
import { isMetaPixelConfigured, applyMetaPixelConsent } from "@/lib/meta-pixel";

interface CookieBannerProps {
  effectiveColorPrimary: string;
  effectiveColorFooterBg: string;
  effectiveColorBorder: string;
  effectiveColorText: string;
  effectiveColorSecondaryText: string;
}

export function CookieBanner({
  effectiveColorPrimary,
  effectiveColorFooterBg,
  effectiveColorBorder,
  effectiveColorText,
  effectiveColorSecondaryText,
}: CookieBannerProps) {
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    // Only meaningful on the exported site (a tracker is present). Reconcile any existing
    // decision, then show the banner only to first-time, undecided visitors.
    if (!getPosthog() && !isMetaPixelConfigured()) return;
    applyPosthogConsent();
    applyMetaPixelConsent();
    if (!getCookiePreferences() && !hasBannerBeenSeen()) {
      setIsVisible(true);
    }
  }, []);

  if (!isVisible) return null;

  const decide = (analytics: boolean, marketing: boolean) => {
    const now = new Date().toISOString();
    const prefs: CookiePreferences = { essential: true, analytics, marketing, savedAt: now };
    saveCookiePreferences(prefs);
    markBannerSeen(now);
    applyPosthogConsent();
    applyMetaPixelConsent();
    setIsVisible(false);
  };

  return (
    <div
      role="region"
      aria-label="Cookie notice"
      className="fixed bottom-0 left-0 right-0 z-50 border-t p-4 shadow-lg"
      style={{ backgroundColor: effectiveColorFooterBg, borderTopColor: effectiveColorBorder }}
    >
      <div className="mx-auto flex max-w-4xl flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2">
          <Cookie className="mt-0.5 h-5 w-5 shrink-0" style={{ color: effectiveColorPrimary }} />
          <p className="text-sm" style={{ color: effectiveColorSecondaryText }}>
            We use cookies for analytics and marketing to understand how visitors use this site and
            to measure our campaigns. Accept all to help us, or keep only what's necessary. You can
            change this anytime under "Manage Cookies".
          </p>
        </div>
        <div className="flex shrink-0 gap-2 self-end sm:self-auto">
          <Button
            variant="outline"
            onClick={() => {
              decide(false, false);
            }}
            style={{
              borderColor: effectiveColorBorder,
              color: effectiveColorSecondaryText,
              backgroundColor: "transparent",
            }}
          >
            Necessary only
          </Button>
          <Button
            onClick={() => {
              decide(true, true);
            }}
            style={{ backgroundColor: effectiveColorPrimary, color: effectiveColorText }}
          >
            Accept all
          </Button>
        </div>
      </div>
    </div>
  );
}
