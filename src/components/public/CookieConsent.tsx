/**
 * @file CookieConsent.tsx
 * @description Cookie preferences dialog triggered from the footer. Lets a visitor grant or
 * withdraw analytics consent at any time. Persists choices to localStorage via @/lib/storage
 * and drives PostHog through applyPosthogConsent. Only offers the categories that actually
 * apply (Essential + Analytics) — no marketing/ads scripts ship, so no marketing toggle is
 * shown. Copy is rendered in the page's current language.
 */

import { useState, useEffect } from "react";
import { Cookie } from "lucide-react";
import {
  type CookiePreferences,
  getCookiePreferences,
  saveCookiePreferences,
  applyPosthogConsent,
} from "@/lib/cookie-consent";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { t } from "@/lib/public/ui-strings";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";

interface CookieConsentProps {
  effectiveColorPrimary: string;
  effectiveColorFooterBg: string;
  effectiveColorBorder: string;
  effectiveColorText: string;
  effectiveColorSecondaryText: string;
  /** Optional link to the site's privacy / cookie policy, shown inside the dialog. */
  privacyPolicyUrl?: string;
}

export function CookieConsent({
  effectiveColorPrimary,
  effectiveColorFooterBg,
  effectiveColorBorder,
  effectiveColorText,
  effectiveColorSecondaryText,
  privacyPolicyUrl,
}: CookieConsentProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [analytics, setAnalytics] = useState(false);
  const lang = usePublicLanguageCode();

  useEffect(() => {
    const saved = getCookiePreferences();
    if (saved) {
      setAnalytics(saved.analytics);
    }
  }, []);

  const handleSave = () => {
    const prefs: CookiePreferences = {
      essential: true,
      analytics,
      // No marketing category is offered; retained as false for the stored shape.
      marketing: false,
      savedAt: new Date().toISOString(),
    };
    saveCookiePreferences(prefs);
    // Drive PostHog: on → upgrade to cookie-based tracking; off → full opt-out.
    applyPosthogConsent();
    setIsOpen(false);
  };

  const handleCancel = () => {
    const saved = getCookiePreferences();
    setAnalytics(saved ? saved.analytics : false);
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
    },
    {
      id: "analytics",
      label: t("cookieAnalytics", lang),
      description: t("cookieAnalyticsDesc", lang),
      checked: analytics,
      disabled: false,
      onChange: setAnalytics,
    },
  ];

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
        className="sm:max-w-md border"
        style={{ backgroundColor: effectiveColorFooterBg, borderColor: effectiveColorBorder }}
      >
        <DialogHeader>
          <DialogTitle style={{ color: effectiveColorText }}>
            {t("cookiePreferences", lang)}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-3 py-4">
          {categories.map((cat) => (
            <div
              key={cat.id}
              className="rounded-lg p-4 border-l-4"
              style={{
                backgroundColor: `${effectiveColorBorder}20`,
                borderLeftColor: effectiveColorPrimary,
              }}
            >
              <div className="flex items-center justify-between mb-1">
                <span className="font-medium" style={{ color: effectiveColorText }}>
                  {cat.label}
                </span>
                <Switch
                  checked={cat.checked}
                  onCheckedChange={cat.onChange}
                  disabled={cat.disabled}
                  style={cat.checked ? { backgroundColor: effectiveColorPrimary } : {}}
                />
              </div>
              <p className="text-sm" style={{ color: effectiveColorSecondaryText }}>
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
              style={{ color: effectiveColorPrimary }}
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
              color: effectiveColorSecondaryText,
              backgroundColor: "transparent",
            }}
          >
            {t("cookieCancel", lang)}
          </Button>
          <Button
            onClick={handleSave}
            style={{ backgroundColor: effectiveColorPrimary, color: effectiveColorText }}
          >
            {t("cookieSave", lang)}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
