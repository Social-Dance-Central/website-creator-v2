/**
 * @file AppNotifications.tsx
 * @description The attendee-facing Notifications plugin, mounted by PageChrome on
 * every app screen (never in the editor preview): the first-visit prompt, the
 * bell on the app home and the announcement popup, all driven by one
 * usePushNotifications. With session reminders published (`reminders`: the page
 * has a festival time zone and My schedule), the attendee's bookmarks are mirrored
 * to the festival project while their subscription is registered
 * (useBookmarkSync). Both share ONE attendee client, so the anonymous session is
 * refreshed in one place. Needs the page's app backend (project URL + anon key)
 * and its push public key; PageChrome only mounts it when both are published
 * (resolveAppConfig → notifications). Export-safe.
 */
import { useState } from "react";
import { usePushNotifications } from "@/hooks/public/use-push-notifications";
import { useBookmarkSync } from "@/hooks/public/use-bookmark-sync";
import { createAttendeeApi } from "@/lib/public/attendee-api";
import type { AppBackendPublic } from "@/lib/public/app-backend-public";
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
}

export function AppNotifications({ backend, publicKey, appName, home, reminders = false }: AppNotificationsProps) {
  // One client per mount: the backend is a build-time constant of the page.
  const [api] = useState(() => createAttendeeApi(backend));
  const push = usePushNotifications({ backend, publicKey, api });
  useBookmarkSync({ api, active: reminders && push.registered });
  return (
    <>
      {home && <NotificationBell push={push} />}
      <NotificationPrompt push={push} />
      <NotificationPopup appName={appName} backend={backend} />
    </>
  );
}
