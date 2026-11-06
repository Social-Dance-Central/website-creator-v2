/**
 * @file CookieConsent.tsx
 * @description Cookie preferences dialog triggered from the footer. Lets a visitor grant or
 * withdraw consent at any time and drives both trackers: PostHog via applyPosthogConsent
 * (analytics) and the Meta Pixel via applyMetaPixelConsent (marketing). Only the categories that
 * actually ship are shown — Analytics when PostHog is enabled, Marketing when the Meta Pixel is
 * enabled — so a visitor never sees a toggle that does nothing. Choices persist to localStorage
 * via @/lib/storage. Copy is rendered in the page's current language.
 */

import { useState, useEffect } from "react";
import { Cookie } from "lucide-react";
import {
  type CookiePreferences,
  getCookiePreferences,
  saveCookiePreferences,
  applyPosthogConsent,
} from "@/lib/cookie-consent";
import { applyMetaPixelConsent } from "@/lib/meta-pixel";
import { applyGoogleTagsConsent } from "@/lib/google-tags";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { t } from "@/lib/public/ui-strings";
import { resolveFooterTextColors } from "@/lib/public/color-contrast";
import { withAlpha } from "@/lib/colors";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { APP_Z } from "@/components/public/app-layers";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";

interface CookieConsentProps {
  effectiveColorPrimary: string;
  effectiveColorFooterBg: string;
  effectiveColorBorder: string;
  effectiveColorText: string;
  effectiveColorSecondaryText: string;
  /** Text color for the primary "Save Preferences" button — the dedicated button-text token
   * (mirrors CTA buttons), so it stays readable on the primary background. */
  effectiveColorButtonText: string;
  /** Explicit owner-chosen footer text color (`page.color_footer_text`); mirrors the footer. */
  footerTextOverride?: string;
  /** Optional link to the site's privacy / cookie policy, shown inside the dialog. */
  privacyPolicyUrl?: string;
  /** Whether the Analytics (PostHog) category applies to this site. Hidden when false. */
  analyticsEnabled?: boolean;
  /** Whether the Marketing (Meta Pixel) category applies to this site. Hidden when false. */
  marketingEnabled?: boolean;
}

export function CookieConsent({
  effectiveColorPrimary,
  effectiveColorFooterBg,
  effectiveColorBorder,
  effectiveColorText,
  effectiveColorSecondaryText,
  effectiveColorButtonText,
  footerTextOverride,
  privacyPolicyUrl,
  analyticsEnabled = true,
  marketingEnabled = true,
}: CookieConsentProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [analytics, setAnalytics] = useState(false);
  const [marketing, setMarketing] = useState(false);
  const lang = usePublicLanguageCode();

  // Re-read persisted consent every time the dialog OPENS (not just on mount): the banner's
  // "Accept all" writes to localStorage while this dialog is already mounted-but-closed, so a
  // mount-only read leaves the toggles showing stale "unchecked" when the visitor later opens
  // "Manage Cookies". Reloading on open keeps the dialog in sync with the banner's decision.
  useEffect(() => {
    if (!isOpen) return;
    const saved = getCookiePreferences();
    setAnalytics(saved?.analytics ?? false);
    setMarketing(saved?.marketing ?? false);
  }, [isOpen]);

  const handleSave = () => {
    const prefs: CookiePreferences = {
      essential: true,
      analytics,
      marketing,
      savedAt: new Date().toISOString(),
    };
    saveCookiePreferences(prefs);
    // Drive PostHog: on → upgrade to cookie-based tracking; off → full opt-out.
    applyPosthogConsent();
    // Drive the Meta Pixel: marketing on → load + track; off → stay off / revoke.
    applyMetaPixelConsent();
    // Drive Google tags: analytics → GA4, marketing → Ads (load once + config + consent update).
    applyGoogleTagsConsent();
    setIsOpen(false);
  };

  const handleCancel = () => {
    const saved = getCookiePreferences();
    setAnalytics(saved ? saved.analytics : false);
    setMarketing(saved ? saved.marketing : false);
    setIsOpen(false);
  };

  const categories = [
    {
      id: "essential",
      label: t("cookieEssential", lang),
      description: t("cookieEssentialDesc", lang),
      checked: true,
      disabled: true,
      onChange: () => {},
      show: true,
    },
    {
      id: "analytics",
      label: t("cookieAnalytics", lang),
      description: t("cookieAnalyticsDesc", lang),
      checked: analytics,
      disabled: false,
      onChange: setAnalytics,
      show: analyticsEnabled,
    },
    {
      id: "marketing",
      label: t("cookieMarketing", lang),
      description: t("cookieMarketingDesc", lang),
      checked: marketing,
      disabled: false,
      onChange: setMarketing,
      show: marketingEnabled,
    },
  ].filter((cat) => cat.show);

  // The dialog surface is `effectiveColorFooterBg`, so its text/accent colors must be
  // derived the same way the footer does (auto-contrast on dark backgrounds, explicit
  // override wins) — otherwise the grey `text`/`secondaryText` tokens read low-contrast
  // on the common dark-footer theme (the "Manage Cookies" popup looked greyed-out).
  const { heading, body: bodyColor, link: linkColor } = resolveFooterTextColors({
    footerBg: effectiveColorFooterBg,
    override: footerTextOverride,
    text: effectiveColorText,
    secondaryText: effectiveColorSecondaryText,
    link: effectiveColorPrimary,
    primary: effectiveColorPrimary,
  });

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger
        render={
          <button
            className="flex items-center gap-1.5 hover:underline transition-colors text-sm"
            style={{ color: effectiveColorSecondaryText }}
          />
        }
      >
        <Cookie className="h-4 w-4" />
        {t("cookieManage", lang)}
      </DialogTrigger>
      <DialogContent
        layerClassName={APP_Z.dialog}
        className="sm:max-w-md border"
        style={{ backgroundColor: effectiveColorFooterBg, borderColor: effectiveColorBorder }}
      >
        <DialogHeader>
          <DialogTitle style={{ color: heading }}>
            {t("cookiePreferences", lang)}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-3 py-4">
          {categories.map((cat) => (
            <div
              key={cat.id}
              className="rounded-lg p-4 border-l-4"
              style={{
                backgroundColor: withAlpha(effectiveColorBorder, 13),
                borderLeftColor: effectiveColorPrimary,
              }}
            >
              <div className="flex items-center justify-between mb-1">
                <span className="font-medium" style={{ color: heading }}>
                  {cat.label}
                </span>
                <Switch
                  checked={cat.checked}
                  onCheckedChange={cat.onChange}
                  disabled={cat.disabled}
                  style={cat.checked ? { backgroundColor: effectiveColorPrimary } : {}}
                />
              </div>
              <p className="text-sm" style={{ color: bodyColor }}>
                {cat.description}
              </p>
            </div>
          ))}
          {privacyPolicyUrl && (
            <a
              href={privacyPolicyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-block text-sm underline"
              style={{ color: linkColor }}
            >
              {t("cookiePolicy", lang)}
            </a>
          )}
        </div>

        <div className="flex justify-end gap-3 pt-2">
          <Button
            variant="outline"
            onClick={handleCancel}
            style={{
              borderColor: effectiveColorBorder,
              color: bodyColor,
              backgroundColor: "transparent",
            }}
          >
            {t("cookieCancel", lang)}
          </Button>
          <Button
            onClick={handleSave}
            style={{ backgroundColor: effectiveColorPrimary, color: effectiveColorButtonText }}
          >
            {t("cookieSave", lang)}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
