/**
 * @file AppNotifications.tsx
 * @description The attendee-facing Notifications plugin, mounted by PageChrome on
 * every app screen (never in the editor preview): the first-visit prompt, the bell on
 * the app home with its announcements inbox (push on/off inside it), the "new
 * announcement" banner, the announcement popup and, with session reminders published,
 * the in-app reminder fallback. Driven by one usePushNotifications and one
 * useAnnouncementInbox. With session reminders published (`reminders`: the page has a
 * festival time zone and My schedule), the attendee's bookmarks are mirrored to the
 * festival project while their subscription is registered (useBookmarkSync), so
 * server.js pushes the reminder; while THIS VISIT's registration is not confirmed
 * (push off, denied, unsupported, or the registration failed), the app shows the same
 * reminder itself while open (useInAppReminders, `inAppReminderMode`; held while the
 * registration is pending), so a confirmed registration never gets both. The inbox reads published announcements with the public key and no session,
 * so it works without push permission (iPhone Safari included). While an attendee
 * account is signed in (`accounts`: Accounts plugin) the bookmarks always sync, merged
 * across the account's devices. Push and bookmark sync use the page's ONE attendee
 * client (sharedAttendeeApi, also the account screen's), so the session is refreshed in
 * one place and a sign-in reaches the push registration at once. A stored account
 * session is checked against `is_app_organizer` even when Accounts is off (the account
 * client's re-check, SEC-APP-1): an organizer's is signed out of the device. Needs
 * the page's app backend (project URL + anon key) and its push public key; PageChrome
 * only mounts it when the plugin is `ready` (resolveAppConfig → notifications).
 * Export-safe.
 */
import { useEffect, useState } from "react";
import { usePushNotifications } from "@/hooks/public/use-push-notifications";
import { useBookmarkSync } from "@/hooks/public/use-bookmark-sync";
import { useAnnouncementInbox } from "@/hooks/public/use-announcement-inbox";
import { useInAppReminders } from "@/hooks/public/use-in-app-reminders";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { sharedAttendeeApi } from "@/lib/public/attendee-api";
import { sharedAccountApi } from "@/lib/public/attendee-account";
import { useAttendeeAccount } from "@/hooks/public/use-attendee-account";
import { inAppReminderMode } from "@/lib/public/in-app-reminders";
import type { AppBackendPublic } from "@/lib/public/app-backend-public";
import type { Page } from "@/types";
import { AnnouncementInbox } from "./AnnouncementInbox";
import { InAppBanners } from "./InAppBanners";
import { NotificationBell } from "./NotificationBell";
import { NotificationPopup } from "./NotificationPopup";
import { NotificationPrompt } from "./NotificationPrompt";

interface AppNotificationsProps {
  backend: AppBackendPublic;
  publicKey: string;
  appName: string;
  /** The bell lives on the app home only (the original app's header bell). */
  home: boolean;
  /** Session reminders are published for this app (resolveAppConfig → reminders). */
  reminders?: boolean;
  /** The (language-resolved) page: the in-app reminder fallback builds the reminder plan from it. */
  page?: Partial<Page>;
  /** The Accounts plugin is live (resolveAppConfig → accounts): a signed-in account's bookmarks always sync. */
  accounts?: boolean;
}

const NO_PAGE: Partial<Page> = {};

export function AppNotifications({ backend, publicKey, appName, home, reminders = false, page, accounts = false }: AppNotificationsProps) {
  const lang = usePublicLanguageCode();
  // The page's one client: the backend is a build-time constant of the page.
  const [api] = useState(() => sharedAttendeeApi(backend));
  // The account client exists even with Accounts OFF: a device signed in while the plugin was on keeps
  // that account's session, which push and the bookmark sync go on using, so it must still get the
  // organizer re-check on load and after every refresh (SEC-APP-1). Only with Accounts on does the account
  // itself count here (its bookmarks always sync).
  const [accountApi] = useState(() => sharedAccountApi(backend));
  const account = useAttendeeAccount(accounts ? accountApi : null);
  const push = usePushNotifications({ publicKey, api });
  useBookmarkSync({ api, active: (reminders && push.registered) || account !== null, account: account?.userId ?? null });
  const inbox = useAnnouncementInbox({ backend });
  // The push state is read after mount (hydration-safe); the fallback waits for it, so a device
  // whose push is on never shows an in-app reminder on its first render.
  const [pushKnown, setPushKnown] = useState(false);
  useEffect(() => {
    setPushKnown(true);
  }, []);
  const inApp = useInAppReminders({
    page: page ?? NO_PAGE,
    lang,
    backend,
    mode: pushKnown && page !== undefined ? inAppReminderMode(reminders, push.registration) : "off",
  });
  return (
    <>
      {home ? <NotificationBell push={push} inbox={inbox} /> : <AnnouncementInbox inbox={inbox} push={push} bell={null} inFooter={false} />}
      <InAppBanners
        reminders={inApp.visible}
        onDismissReminder={inApp.dismiss}
        announcement={inbox.open ? null : inbox.banner}
        onOpenAnnouncement={() => { inbox.setOpen(true); }}
        onDismissAnnouncement={inbox.dismissBanner}
      />
      <NotificationPrompt push={push} />
      <NotificationPopup appName={appName} backend={backend} onShown={inbox.markShown} onRead={inbox.markRead} />
    </>
  );
}
