/**
 * @file AppInstallBanner.tsx
 * @description Install banner, an App mode setting (Admin → App mode, on by
 * default): on phones, a
 * small card at the bottom invites visitors to add the app to their home screen.
 * Android (Chrome, Samsung Internet…): an "Install" button opens the browser's
 * own install dialog via the captured `beforeinstallprompt` event — shown only
 * when the browser offers it, so never once installed. iPhone/iPad (no install
 * API): the Share → "Add to Home Screen" steps. Never on desktop, inside the
 * installed app, in social in-app browsers (they cannot install), or in the
 * editor preview (PageChrome gates on isPreview). "Not now" hides it for 14 days.
 * An accepted install (the Install dialog or the browser's `appinstalled`) is
 * remembered in storage, so the card never comes back in that browser; the
 * captured event is dropped from `window` once `prompt()` uses it (it works once),
 * so a remount on the next page cannot re-offer it.
 * Sits above the visible part of the compact app footer (app-footer-offset), so
 * the footer's bell and account button stay tappable while it shows.
 * Decided after mount (hydration-safe). Export-safe.
 */
import { useEffect, useState } from "react";
import { Share, X } from "lucide-react";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { APP_Z } from "@/components/public/app-layers";
import { APP_SURFACE_STYLE } from "@/components/public/app-surface";
import { t, tf } from "@/lib/public/ui-strings";
import { readStorageString, writeStorageString } from "@/lib/storage";
import { setInstallBannerDeciding, setInstallBannerShowing, useCookieBannerShowing } from "@/lib/public/install-banner-state";
import { APP_FOOTER_OFFSET_BOTTOM, appFooterOffsetPadding } from "./app-footer-offset";

export const INSTALL_BANNER_DISMISSED_KEY = "app-install-banner-dismissed";
/** Set (to the time) once the app was installed from this browser: no banner any more. */
export const INSTALL_BANNER_INSTALLED_KEY = "app-install-banner-installed";
const SNOOZE_MS = 14 * 24 * 60 * 60 * 1000;
/** iOS has no install event: show the steps once the visitor has settled in. */
const IOS_DELAY_MS = 2500;
/**
 * Grace window after mount while we wait to see whether the browser will offer the install
 * (Android's `beforeinstallprompt` usually fires a beat after load). The notification prompt
 * holds back while we are "deciding", so it cannot slip in ahead of the install banner. When it
 * passes with no event the notification prompt is free to show.
 */
export const INSTALL_DECISION_MS = 2000;

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

declare global {
  interface Window {
    /** Captured by index.html before React loads (scaffold.ts appHead), so an early event isn't lost. */
    __sdcInstallPrompt?: Event;
  }
}

export type InstallPlatform = "android" | "ios" | null;

/** Instagram, Facebook, TikTok… webviews and Android WebViews cannot install apps. */
const IN_APP_BROWSER = /Instagram|FBAN|FBAV|FB_IAB|TikTok|musical_ly|Line\/|Snapchat|; wv\)/i;

/** Which install flow a device gets; null = no banner (desktop, installed, in-app browser). */
export function installPlatform(
  nav: { userAgent: string; maxTouchPoints?: number },
  standalone: boolean,
): InstallPlatform {
  if (standalone || IN_APP_BROWSER.test(nav.userAgent)) return null;
  // iPadOS reports a desktop Mac UA; touch points give it away.
  if (/iPhone|iPod|iPad/.test(nav.userAgent) || (/Macintosh/.test(nav.userAgent) && (nav.maxTouchPoints ?? 0) > 1)) {
    return "ios";
  }
  if (/Android/.test(nav.userAgent)) return "android";
  return null;
}

function isStandalone(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as { standalone?: boolean }).standalone === true
  );
}

function isSnoozed(): boolean {
  if (readStorageString(INSTALL_BANNER_INSTALLED_KEY)) return true;
  // Unavailable storage reads as "never dismissed" (0), which is not snoozed.
  const at = Number(readStorageString(INSTALL_BANNER_DISMISSED_KEY) ?? "0");
  return Date.now() - at < SNOOZE_MS;
}

/** The app is installed: forget the (spent) prompt event and never offer the banner again. */
function rememberInstalled(): void {
  window.__sdcInstallPrompt = undefined;
  // Storage unavailable: hidden for this page only.
  writeStorageString(INSTALL_BANNER_INSTALLED_KEY, String(Date.now()));
}

interface AppInstallBannerProps {
  appName: string;
  /** Home-screen icon shown in the card (the export's /app-icons/icon-192.png). */
  iconUrl?: string;
}

export function AppInstallBanner({ appName, iconUrl = "/app-icons/icon-192.png" }: AppInstallBannerProps) {
  const lang = usePublicLanguageCode();
  const [platform, setPlatform] = useState<InstallPlatform>(null);
  const [promptEvent, setPromptEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [visible, setVisible] = useState(false);
  // The grace window is over: either it showed, the time passed, or it was dismissed. Latches
  // true so the notification prompt stops waiting even if the install never gets offered.
  const [decided, setDecided] = useState(false);
  const [iconOk, setIconOk] = useState(true);

  useEffect(() => {
    const detected = installPlatform(navigator, isStandalone());
    if (!detected || isSnoozed()) return;
    setPlatform(detected);

    const offer = (event: Event) => {
      event.preventDefault();
      setPromptEvent(event as BeforeInstallPromptEvent);
      setVisible(true);
    };
    const onInstalled = () => {
      setVisible(false);
      rememberInstalled();
    };
    if (window.__sdcInstallPrompt) offer(window.__sdcInstallPrompt);
    window.addEventListener("beforeinstallprompt", offer);
    window.addEventListener("appinstalled", onInstalled);
    const timer = detected === "ios" ? window.setTimeout(() => { setVisible(true); }, IOS_DELAY_MS) : undefined;
    return () => {
      window.removeEventListener("beforeinstallprompt", offer);
      window.removeEventListener("appinstalled", onInstalled);
      window.clearTimeout(timer);
    };
  }, []);

  // The cookie banner (same bottom edge) goes first: wait while it is up.
  const cookieBannerShowing = useCookieBannerShowing();
  const showing = visible && platform !== null && !cookieBannerShowing;
  // Still deciding whether we will show: a candidate device, not on screen yet, the grace window
  // not yet closed, and nothing else in the way. The notification prompt waits on this.
  const deciding = platform !== null && !visible && !decided && !cookieBannerShowing;

  // Close the grace window after INSTALL_DECISION_MS without the install being offered. The timer
  // runs only while we are a waiting candidate; a showing card or the cookie banner pauses it.
  useEffect(() => {
    if (platform === null || visible || decided || cookieBannerShowing) return;
    const timer = window.setTimeout(() => { setDecided(true); }, INSTALL_DECISION_MS);
    return () => { window.clearTimeout(timer); };
  }, [platform, visible, decided, cookieBannerShowing]);

  // Tell the notification prompt (same bottom edge) whether the card is really on screen.
  useEffect(() => {
    setInstallBannerShowing(showing);
    return () => { setInstallBannerShowing(false); };
  }, [showing]);
  // The install banner shows: the decision window is over for good.
  useEffect(() => {
    if (showing) setDecided(true);
  }, [showing]);
  // Tell the notification prompt to hold back while the decision window is open.
  useEffect(() => {
    setInstallBannerDeciding(deciding);
    return () => { setInstallBannerDeciding(false); };
  }, [deciding]);

  if (!showing) return null;

  const dismiss = () => {
    setVisible(false);
    // Storage unavailable: hidden for this visit only.
    writeStorageString(INSTALL_BANNER_DISMISSED_KEY, String(Date.now()));
  };
  const install = async () => {
    if (!promptEvent) return;
    // A prompt event works once: drop the copy index.html captured, so a remount
    // (the next page) never re-offers a spent event.
    window.__sdcInstallPrompt = undefined;
    let outcome: "accepted" | "dismissed";
    try {
      await promptEvent.prompt();
      ({ outcome } = await promptEvent.userChoice);
    } catch {
      // Already used or refused by the browser (InvalidStateError…): nothing left
      // to offer on this page.
      setPromptEvent(null);
      setVisible(false);
      return;
    }
    setPromptEvent(null);
    if (outcome === "accepted") {
      setVisible(false);
      rememberInstalled();
    } else {
      dismiss();
    }
  };

  const [beforeShare = "", afterShare = ""] = t("installAppIos", lang).split("{share}");

  return (
    <div
      data-app-install-banner={platform}
      role="region"
      aria-label={tf("installAppTitle", lang, { name: appName })}
      className={`fixed inset-x-0 ${APP_Z.edge} px-3`}
      style={{ bottom: APP_FOOTER_OFFSET_BOTTOM, paddingBottom: appFooterOffsetPadding("0.75rem") }}
    >
      <div className="mx-auto flex max-w-md items-center gap-3 rounded-2xl p-3" style={APP_SURFACE_STYLE}>
        {iconOk && (
          <img
            src={iconUrl}
            alt=""
            className="h-11 w-11 shrink-0 rounded-xl object-cover"
            onError={() => { setIconOk(false); }}
          />
        )}
        <div className="min-w-0 flex-1">
          <p className="text-base font-bold leading-snug">{tf("installAppTitle", lang, { name: appName })}</p>
          <p className="text-base leading-snug opacity-80">
            {platform === "ios" ? (
              <>
                {beforeShare}
                <Share className="mx-0.5 inline h-3.5 w-3.5 align-[-2px]" aria-label={t("appShareIcon", lang)} />
                {afterShare}
              </>
            ) : (
              t("installAppAndroid", lang)
            )}
          </p>
        </div>
        {platform === "android" && promptEvent && (
          <button
            type="button"
            onClick={() => { void install(); }}
            className="shrink-0 rounded-full bg-primary px-4 py-2 text-base font-semibold text-primary-foreground"
          >
            {t("installAppButton", lang)}
          </button>
        )}
        <button
          type="button"
          onClick={dismiss}
          aria-label={t("installAppDismiss", lang)}
          className="shrink-0 rounded-full p-1.5 opacity-80 hover:opacity-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
