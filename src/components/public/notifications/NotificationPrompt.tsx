/**
 * @file NotificationPrompt.tsx
 * @description First-visit "Stay updated!" card at the bottom of the app
 * (Notifications plugin), as in the original festival app: Enable asks the
 * browser for permission and subscribes; Not now hides it for good. It waits
 * while the cookie banner or the install banner is actually on screen (all sit at the bottom, above the visible
 * part of the app footer — app-footer-offset — so its bell stays tappable) and never shows
 * in Safari on iPhone, where push needs the installed app. In the app's own surface look at 16px
 * (app-surface.tsx), like the inbox, the banners and the popup. Export-safe.
 */
import { Bell } from "lucide-react";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { APP_Z } from "@/components/public/app-layers";
import { APP_SURFACE_STYLE } from "@/components/public/app-surface";
import { useCookieBannerShowing, useInstallBannerDeciding, useInstallBannerShowing } from "@/lib/public/install-banner-state";
import { t } from "@/lib/public/ui-strings";
import type { PushNotifications } from "@/hooks/public/use-push-notifications";
import { APP_FOOTER_OFFSET_BOTTOM, appFooterOffsetPadding } from "@/components/public/app-footer-offset";

export function NotificationPrompt({ push }: { push: PushNotifications }) {
  const lang = usePublicLanguageCode();
  // The banner publishes whether it is really on screen (it appears only after the browser's
  // install event, and not at all when the App mode setting is off), so the prompt waits
  // only while it is actually in the way. It also waits during the banner's short "deciding"
  // grace window after load, so it cannot pop up ahead of a `beforeinstallprompt` that is about
  // to arrive; once that window closes (no install was offered) the prompt is free to show.
  const bannerShowing = useInstallBannerShowing();
  const bannerDeciding = useInstallBannerDeciding();
  const cookieBannerShowing = useCookieBannerShowing();
  if (!push.shouldPrompt || bannerShowing || bannerDeciding || cookieBannerShowing) return null;
  return (
    <div data-notification-prompt role="region" aria-label={t("notifyPromptTitle", lang)} className={`fixed inset-x-0 ${APP_Z.edge} px-3`} style={{ bottom: APP_FOOTER_OFFSET_BOTTOM, paddingBottom: appFooterOffsetPadding("12px") }}>
      <div className="mx-auto flex max-w-md items-center gap-3 rounded-2xl p-3" style={APP_SURFACE_STYLE}>
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary" aria-hidden>
          <Bell className="h-6 w-6" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-base font-semibold">{t("notifyPromptTitle", lang)}</p>
          <p className="text-base leading-snug opacity-80">{t("notifyPromptBody", lang)}</p>
        </div>
        <div className="flex shrink-0 flex-col gap-1.5 sm:flex-row">
          <button
            type="button"
            onClick={push.dismiss}
            className="rounded-full px-3 py-1.5 text-base font-semibold opacity-80 hover:bg-foreground/5 hover:opacity-100"
          >
            {t("installAppDismiss", lang)}
          </button>
          <button
            type="button"
            onClick={() => { void push.enable(); }}
            disabled={push.busy}
            className="rounded-full bg-primary px-3.5 py-1.5 text-base font-bold text-primary-foreground disabled:opacity-60"
          >
            {push.busy ? t("notifyEnabling", lang) : t("notifyEnable", lang)}
          </button>
        </div>
      </div>
    </div>
  );
}
