/**
 * @file NotificationPrompt.tsx
 * @description First-visit "Stay updated!" card at the bottom of the app
 * (Notifications plugin), as in the original festival app: Enable asks the
 * browser for permission and subscribes; Not now hides it for good. It waits
 * while the install banner is actually on screen (both sit at the bottom) and never shows
 * in Safari on iPhone, where push needs the installed app. Export-safe.
 */
import { Bell } from "lucide-react";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { useInstallBannerShowing } from "@/lib/public/install-banner-state";
import { t } from "@/lib/public/ui-strings";
import type { PushNotifications } from "@/hooks/public/use-push-notifications";

export function NotificationPrompt({ push }: { push: PushNotifications }) {
  const lang = usePublicLanguageCode();
  // The banner publishes whether it is really on screen (it appears only after the browser's
  // install event, and not at all when the App mode setting is off), so the prompt waits
  // only while it is actually in the way.
  const bannerShowing = useInstallBannerShowing();
  if (!push.shouldPrompt || bannerShowing) return null;
  return (
    <div data-notification-prompt role="region" aria-label={t("notifyPromptTitle", lang)} className="fixed inset-x-0 bottom-0 z-50 px-3 pb-[max(12px,env(safe-area-inset-bottom))]">
      <div className="mx-auto flex max-w-md items-center gap-3 rounded-2xl border border-border bg-card p-3 text-card-foreground shadow-lg">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary" aria-hidden>
          <Bell className="h-6 w-6" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">{t("notifyPromptTitle", lang)}</p>
          <p className="text-xs text-muted-foreground">{t("notifyPromptBody", lang)}</p>
        </div>
        <div className="flex shrink-0 flex-col gap-1.5 sm:flex-row">
          <button
            type="button"
            onClick={push.dismiss}
            className="rounded-full px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:bg-foreground/5"
          >
            {t("installAppDismiss", lang)}
          </button>
          <button
            type="button"
            onClick={() => { void push.enable(); }}
            disabled={push.busy}
            className="rounded-full bg-primary px-3.5 py-1.5 text-xs font-bold text-primary-foreground disabled:opacity-60"
          >
            {push.busy ? t("notifyEnabling", lang) : t("notifyEnable", lang)}
          </button>
        </div>
      </div>
    </div>
  );
}
