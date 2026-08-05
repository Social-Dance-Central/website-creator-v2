/**
 * @file CookieBanner.tsx
 * @description First-visit, informational cookie notice for the published site. It does NOT
 * block analytics: PostHog is already capturing anonymously (cookieless) on load. Accepting
 * upgrades to cookie-based tracking; dismissing keeps anonymous mode. The banner only renders
 * when PostHog is present (⇒ exported site with analytics enabled) and no prior decision
 * exists — so it never shows in the editor preview or for returning visitors.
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
    // Only meaningful on the exported site (PostHog present). Reconcile any existing
    // decision, then show the banner only to first-time, undecided visitors.
    if (!getPosthog()) return;
    applyPosthogConsent();
    if (!getCookiePreferences() && !hasBannerBeenSeen()) {
      setIsVisible(true);
    }
  }, []);

  if (!isVisible) return null;

  const handleAccept = () => {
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
  };

  const handleDismiss = () => {
    // Keep anonymous (cookieless) analytics; just remember the banner was shown.
    markBannerSeen(new Date().toISOString());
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
            We use privacy-friendly analytics to understand how visitors use this site.
            Accept to help us with anonymous, cookie-based insights, or dismiss to keep
            things anonymous.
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
            Dismiss
          </Button>
          <Button
            onClick={handleAccept}
            style={{ backgroundColor: effectiveColorPrimary, color: effectiveColorText }}
          >
            Accept
          </Button>
        </div>
      </div>
    </div>
  );
}
