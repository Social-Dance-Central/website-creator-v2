import { useState, useEffect } from "react";
import { Cookie } from "lucide-react";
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

interface CookiePreferences {
  essential: boolean;
  analytics: boolean;
  marketing: boolean;
  savedAt: string;
}

const STORAGE_KEY = "cookie_preferences";

export const CookieConsent = ({
  effectiveColorPrimary,
  effectiveColorFooterBg,
  effectiveColorBorder,
  effectiveColorText,
  effectiveColorSecondaryText,
}: CookieConsentProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const [analytics, setAnalytics] = useState(false);
  const [marketing, setMarketing] = useState(false);

  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      try {
        const prefs: CookiePreferences = JSON.parse(saved);
        setAnalytics(prefs.analytics);
        setMarketing(prefs.marketing);
      } catch {
        // Invalid stored data, use defaults
      }
    }
  }, []);

  const handleSave = () => {
    const preferences: CookiePreferences = {
      essential: true,
      analytics,
      marketing,
      savedAt: new Date().toISOString(),
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
    setIsOpen(false);
  };

  const handleCancel = () => {
    // Reset to saved values
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      try {
        const prefs: CookiePreferences = JSON.parse(saved);
        setAnalytics(prefs.analytics);
        setMarketing(prefs.marketing);
      } catch {
        setAnalytics(false);
        setMarketing(false);
      }
    } else {
      setAnalytics(false);
      setMarketing(false);
    }
    setIsOpen(false);
  };

  const cookieCategories = [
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
      <DialogTrigger asChild>
        <button
          className="flex items-center gap-1.5 hover:underline transition-colors text-sm"
          style={{ color: effectiveColorSecondaryText }}
        >
          <Cookie className="h-4 w-4" />
          Manage Cookies
        </button>
      </DialogTrigger>
      <DialogContent
        className="sm:max-w-md border"
        style={{
          backgroundColor: effectiveColorFooterBg,
          borderColor: effectiveColorBorder,
        }}
      >
        <DialogHeader>
          <DialogTitle style={{ color: effectiveColorText }}>
            Cookie Preferences
          </DialogTitle>
        </DialogHeader>
        
        <div className="space-y-3 py-4">
          {cookieCategories.map((category) => (
            <div
              key={category.id}
              className="rounded-lg p-4 border-l-4"
              style={{
                backgroundColor: `${effectiveColorBorder}20`,
                borderLeftColor: effectiveColorPrimary,
              }}
            >
              <div className="flex items-center justify-between mb-1">
                <span
                  className="font-medium"
                  style={{ color: effectiveColorText }}
                >
                  {category.label}
                </span>
                <Switch
                  checked={category.checked}
                  onCheckedChange={category.onChange}
                  disabled={category.disabled}
                  style={{
                    // Custom color for checked state
                    ...(category.checked && {
                      backgroundColor: effectiveColorPrimary,
                    }),
                  }}
                  className={category.checked ? "" : ""}
                />
              </div>
              <p
                className="text-sm"
                style={{ color: effectiveColorSecondaryText }}
              >
                {category.description}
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
            style={{
              backgroundColor: effectiveColorPrimary,
              color: effectiveColorText,
            }}
          >
            ✓ Save Preferences
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};
