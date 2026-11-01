/**
 * @file AppNotifications.tsx
 * @description The attendee-facing Notifications plugin, mounted by PageChrome on
 * every app screen (never in the editor preview): the first-visit prompt, the
 * bell on the app home and the announcement popup, all driven by one
 * usePushNotifications. Needs the page's app backend (project URL + anon key)
 * and its push public key; PageChrome only mounts it when both are published
 * (resolveAppConfig → notifications). Export-safe.
 */
import { usePushNotifications } from "@/hooks/public/use-push-notifications";
import type { AppBackendPublic } from "@/lib/public/organizer-api";
import { NotificationBell } from "./NotificationBell";
import { NotificationPopup } from "./NotificationPopup";
import { NotificationPrompt } from "./NotificationPrompt";

interface AppNotificationsProps {
  backend: AppBackendPublic;
  publicKey: string;
  appName: string;
  /** The bell lives on the app home only (the original app's header bell). */
  home: boolean;
}

export function AppNotifications({ backend, publicKey, appName, home }: AppNotificationsProps) {
  const push = usePushNotifications({ backend, publicKey });
  return (
    <>
      {home && <NotificationBell push={push} />}
      <NotificationPrompt push={push} />
      <NotificationPopup appName={appName} backend={backend} />
    </>
  );
}
