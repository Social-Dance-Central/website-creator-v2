/**
 * @file NotificationPopup.tsx
 * @description In-app popup for an announcement (Notifications plugin), as in
 * the original festival app. Opens in three cases: the push arrived while the
 * app was open (the service worker posts PUSH_RECEIVED), the attendee tapped the
 * OS notification with the app open (NOTIFICATION_CLICK), or the tap opened the
 * app fresh with `?ntitle=…&nbody=…` in the URL (read once, then removed from
 * the address bar). Export-safe; rendered inside the themed root.
 */
import { useEffect, useState } from "react";
import { Bell, X } from "lucide-react";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { t } from "@/lib/public/ui-strings";

interface Announcement {
  title: string;
  body: string;
}

export function NotificationPopup({ appName }: { appName: string }) {
  const lang = usePublicLanguageCode();
  const [announcement, setAnnouncement] = useState<Announcement | null>(null);

  useEffect(() => {
    // Case 1: opened from a notification while the app was closed.
    try {
      const url = new URL(window.location.href);
      const title = url.searchParams.get("ntitle");
      const body = url.searchParams.get("nbody");
      if (title !== null || body !== null) {
        setAnnouncement({ title: title || appName, body: body ?? "" });
        url.searchParams.delete("ntitle");
        url.searchParams.delete("nbody");
        window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
      }
    } catch {
      /* ignore */
    }
    // Cases 2 + 3: messages from the service worker while the app is open.
    if (!("serviceWorker" in navigator)) return;
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; title?: string; body?: string } | null;
      if (!data || (data.type !== "PUSH_RECEIVED" && data.type !== "NOTIFICATION_CLICK")) return;
      setAnnouncement({ title: data.title || appName, body: data.body ?? "" });
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => {
      navigator.serviceWorker.removeEventListener("message", onMessage);
    };
  }, [appName]);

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
