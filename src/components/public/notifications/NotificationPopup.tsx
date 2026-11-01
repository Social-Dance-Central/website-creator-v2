/**
 * @file NotificationPopup.tsx
 * @description In-app popup for an announcement (Notifications plugin), as in
 * the original festival app. Opens in three cases: the push arrived while the
 * app was open (the service worker posts PUSH_RECEIVED), the attendee tapped the
 * OS notification with the app open (NOTIFICATION_CLICK), or the tap opened the
 * app fresh with `?nid=<announcement id>` in the URL (read once, then removed from
 * the address bar). In that last case the popup shows only what the festival
 * project serves as a PUBLISHED announcement with that id — never text from the
 * URL, so a crafted link cannot pass attacker text off as an official
 * announcement (the old `?ntitle=…&nbody=…` parameters are ignored and removed).
 * Export-safe; rendered inside the themed root.
 */
import { useEffect, useState } from "react";
import { Bell, X } from "lucide-react";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { fetchPublishedAnnouncement } from "@/lib/public/attendee-api";
import type { AppBackendPublic } from "@/lib/public/app-backend-public";
import { t } from "@/lib/public/ui-strings";

interface Announcement {
  title: string;
  body: string;
}

const LAUNCH_PARAMS = ["nid", "ntitle", "nbody"];

export function NotificationPopup({ appName, backend }: { appName: string; backend: AppBackendPublic }) {
  const lang = usePublicLanguageCode();
  const [announcement, setAnnouncement] = useState<Announcement | null>(null);

  useEffect(() => {
    let cancelled = false;
    // Case 1: opened from a notification while the app was closed.
    try {
      const url = new URL(window.location.href);
      const id = url.searchParams.get("nid");
      if (LAUNCH_PARAMS.some((p) => url.searchParams.has(p))) {
        for (const p of LAUNCH_PARAMS) url.searchParams.delete(p);
        window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
      }
      if (id) {
        void fetchPublishedAnnouncement(backend, id).then((found) => {
          if (!cancelled && found) setAnnouncement({ title: found.title || appName, body: found.body ?? "" });
        });
      }
    } catch {
      /* ignore */
    }
    // Cases 2 + 3: messages from the service worker while the app is open.
    if (!("serviceWorker" in navigator)) {
      return () => {
        cancelled = true;
      };
    }
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; title?: string; body?: string } | null;
      if (!data || (data.type !== "PUSH_RECEIVED" && data.type !== "NOTIFICATION_CLICK")) return;
      setAnnouncement({ title: data.title || appName, body: data.body ?? "" });
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => {
      cancelled = true;
      navigator.serviceWorker.removeEventListener("message", onMessage);
    };
  }, [appName, backend]);

  if (!announcement) return null;
  const close = () => {
    setAnnouncement(null);
  };
  return (
    <div
      data-notification-popup
      role="dialog"
      aria-modal="true"
      aria-label={t("notifyPopupLabel", lang)}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 px-4"
      onClick={close}
    >
      <div
        className="relative w-full max-w-sm rounded-2xl border border-primary/30 bg-card p-6 text-card-foreground shadow-2xl"
        onClick={(e) => { e.stopPropagation(); }}
      >
        <button type="button" onClick={close} aria-label={t("installAppDismiss", lang)} className="absolute right-3 top-3 text-muted-foreground hover:text-foreground">
          <X className="h-5 w-5" aria-hidden />
        </button>
        <div className="flex flex-col items-center text-center">
          <span className="mb-4 rounded-full bg-primary/10 p-3 text-primary" aria-hidden>
            <Bell className="h-8 w-8" />
          </span>
          <h2 className="mb-3 text-xl font-bold text-primary" style={{ fontFamily: "var(--font-heading)" }}>{announcement.title}</h2>
          {announcement.body && <p className="mb-5 whitespace-pre-line text-base leading-relaxed">{announcement.body}</p>}
          <button type="button" onClick={close} className="rounded-full bg-primary px-10 py-3 text-base font-semibold text-primary-foreground">
            {t("notifyGotIt", lang)}
          </button>
        </div>
      </div>
    </div>
  );
}
