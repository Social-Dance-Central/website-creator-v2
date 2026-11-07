/**
 * @file AppPluginChrome.tsx
 * @description Everything PageChrome draws ONLY when the site is in app mode, behind
 * one lazy boundary: the install banner, the Notifications plugin (first-visit prompt,
 * bell + inbox, banners, popup), the Accounts plugin (button + sign-in sheet) and the
 * editor preview's still bell / account button. PageChrome loads this module with
 * `lazyWithReload` only when `app.enabled`, so a plain website (editor preview and every
 * exported non-app site) never downloads it, and the festival-app chrome (push client,
 * announcement inbox, attendee account client, Base UI toast) stays out of the editor's
 * and the exports' startup bundle. Export prerender awaits the lazy boundary, so the
 * prerendered HTML is the same as before; on the client React keeps that HTML until the
 * chunk resolves, then hydrates it. Export-safe.
 */
import { useEffect } from "react";
import type { Page } from "@/types";
import type { AppConfig } from "@/lib/public/app-config";
import { dropLoginLinkHandoff } from "@/lib/public/login-link-handoff";
import { AppInstallBanner } from "./AppInstallBanner";
import { AppNotifications } from "./notifications/AppNotifications";
import { NotificationBell, PREVIEW_PUSH } from "./notifications/NotificationBell";
import { AppAccount } from "./account/AppAccount";
import { AccountButton } from "./account/AccountButton";

export interface AppPluginChromeProps {
  page: Page;
  /** resolveAppConfig(page), already `enabled`. */
  app: AppConfig;
  isPreview: boolean;
  /** App mode on AND this renderer is an app screen (PageChrome's `isApp`). */
  isApp: boolean;
  appScreen?: "home" | "subpage";
  /** The compact app footer is on (the bell / account button live in its row). */
  useCompactFooter: boolean;
}

export function AppPluginChrome({ page, app, isPreview, isApp, appScreen, useCompactFooter }: AppPluginChromeProps) {
  // A sign-in link's fragment the head script handed over: AppAccount, a child, takes it in
  // its own mount effect, which runs before this one. Whatever is left (Accounts off, the preview, a
  // screen without the account) is dropped, so the one-time secret does not stay on `window`.
  useEffect(() => {
    dropLoginLinkHandoff();
  }, []);
  return (
    <>
      {/* Install banner (App mode setting): phones only, decided after mount; never in the editor preview. */}
      {!isPreview && app.installBanner && <AppInstallBanner appName={app.shortName} />}

      {/* Notifications plugin: first-visit prompt, home bell and announcement popup; never in the editor preview,
          which only draws the bell, still, where the attendee will see it. */}
      {!isPreview && isApp && app.notifications && app.backend && (
        <AppNotifications backend={app.backend} publicKey={app.pushPublicKey} appName={app.name} home={appScreen === "home"} reminders={app.reminders} page={page} accounts={app.accounts} />
      )}
      {isPreview && isApp && app.notifications && appScreen === "home" && <NotificationBell push={PREVIEW_PUSH} />}

      {/* Accounts plugin: optional attendee sign-in (button on the home, sheet, sign-in links); the preview draws the button, still. */}
      {!isPreview && isApp && app.accounts && app.backend && (
        <AppAccount backend={app.backend} home={appScreen === "home"} syncBookmarks={!app.notifications} besideBell={app.notifications && !useCompactFooter} page={page} teams={app.teams} />
      )}
      {isPreview && isApp && app.accounts && appScreen === "home" && <AccountButton account={null} besideBell={app.notifications && !useCompactFooter} />}
    </>
  );
}
