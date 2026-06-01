/**
 * @file CookieConsent.tsx
 * @description Cookie preferences dialog triggered from footer.
 * Persists choices to localStorage via @/lib/storage.
 */

import { useState, useEffect } from "react";
import { z } from "zod";
import { Cookie } from "lucide-react";
import { getStorageItem, setStorageItem } from "@/lib/storage";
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
}

const cookiePrefsSchema = z.object({
  essential: z.boolean(),
  analytics: z.boolean(),
  marketing: z.boolean(),
  savedAt: z.string(),
});

type CookiePreferences = z.infer<typeof cookiePrefsSchema>;

const STORAGE_KEY = "cookie_preferences";

export function CookieConsent({
  effectiveColorPrimary,
  effectiveColorFooterBg,
  effectiveColorBorder,
  effectiveColorText,
  effectiveColorSecondaryText,
}: CookieConsentProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [analytics, setAnalytics] = useState(false);
  const [marketing, setMarketing] = useState(false);

  useEffect(() => {
    const saved = getStorageItem<CookiePreferences>(STORAGE_KEY, cookiePrefsSchema);
    if (saved) {
      setAnalytics(saved.analytics);
      setMarketing(saved.marketing);
    }
  }, []);

  const handleSave = () => {
    const prefs: CookiePreferences = {
      essential: true,
      analytics,
      marketing,
      savedAt: new Date().toISOString(),
    };
    setStorageItem(STORAGE_KEY, prefs);
    setIsOpen(false);
  };

  const handleCancel = () => {
    const saved = getStorageItem<CookiePreferences>(STORAGE_KEY, cookiePrefsSchema);
    if (saved) {
      setAnalytics(saved.analytics);
      setMarketing(saved.marketing);
    } else {
      setAnalytics(false);
      setMarketing(false);
    }
    setIsOpen(false);
  };

  const categories = [
    {
      id: "essential",
      label: "Essential",
      description: "Required for the website to function. Cannot be disabled.",
      checked: true,
      disabled: true,
      onChange: () => {},
    },
    {
      id: "analytics",
      label: "Analytics",
      description: "Help us understand how visitors interact with our website.",
      checked: analytics,
      disabled: false,
      onChange: setAnalytics,
    },
    {
      id: "marketing",
      label: "Marketing",
      description: "Used for targeted advertising and measuring ad effectiveness.",
      checked: marketing,
      disabled: false,
      onChange: setMarketing,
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
        Manage Cookies
      </DialogTrigger>
      <DialogContent
        className="sm:max-w-md border"
        style={{ backgroundColor: effectiveColorFooterBg, borderColor: effectiveColorBorder }}
      >
        <DialogHeader>
          <DialogTitle style={{ color: effectiveColorText }}>Cookie Preferences</DialogTitle>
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
            Cancel
          </Button>
          <Button
            onClick={handleSave}
            style={{ backgroundColor: effectiveColorPrimary, color: effectiveColorText }}
          >
            Save Preferences
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
