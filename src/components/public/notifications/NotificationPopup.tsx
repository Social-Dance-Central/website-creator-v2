/**
 * @file NotificationPopup.tsx
 * @description In-app popup for an announcement (Notifications plugin), as in
 * the original festival app. Opens in three cases: the push arrived while the
 * app was open (the service worker posts PUSH_RECEIVED), the attendee tapped the
 * OS notification of an announcement with the app open (NOTIFICATION_CLICK; the
 * app also moves to the notification's page in place, through react-router when
 * available, and a reminder's tap only opens its schedule page), or the tap opened the
 * app fresh with `?nid=<announcement id>` in the URL (read once, then removed from
 * the address bar). In that last case the popup shows only what the festival
 * project serves as a PUBLISHED announcement with that id — never text from the
 * URL, so a crafted link cannot pass attacker text off as an official
 * announcement (the old `?ntitle=…&nbody=…` parameters are ignored and removed).
 * The announcement's type (schema 10) shows as its icon and, for a schedule change or an
 * urgent one, its name above the title; a push from a worker that sends no type is an
 * untyped (info) announcement. Every announcement it shows is reported (`onShown`) so the
 * inbox reloads and never banners it again. Export-safe; rendered inside the themed root.
 */
import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { isUuid } from "@shared/uuid";
import { announcementKind, type AnnouncementKind } from "@shared/announcement-kinds";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { useSiteNavigate } from "@/components/public/SiteNavigateContext";
import { fetchPublishedAnnouncement } from "@/lib/public/attendee-api";
import type { AppBackendPublic } from "@/lib/public/app-backend-public";
import { t } from "@/lib/public/ui-strings";
import { AnnouncementKindIcon, KIND_LABEL_KEY, URGENT_COLOR } from "./app-surface";

interface Announcement {
  title: string;
  body: string;
  kind: AnnouncementKind;
}

const LAUNCH_PARAMS = ["nid", "ntitle", "nbody"];

/** An announcement id posted by the service worker, or undefined (a reminder, or an older worker). */
const announcementId = (id: unknown): string | undefined => (isUuid(id) ? id : undefined);

/**
 * A notification link as a path of this app (path + query + hash), or null when it is not one: the
 * service worker already resolves links to app paths, and this re-checks what arrives by message.
 */
function appPath(url: unknown): string | null {
  if (typeof url !== "string" || !url.startsWith("/")) return null;
  try {
    const resolved = new URL(url, window.location.origin);
    return resolved.origin === window.location.origin ? resolved.pathname + resolved.search + resolved.hash : null;
  } catch {
    return null;
  }
}

export interface NotificationPopupProps {
  appName: string;
  backend: AppBackendPublic;
  /** An announcement was shown (its id when known): the inbox never banners it again and reloads. */
  onShown?: (id: string | undefined) => void;
}

export function NotificationPopup({ appName, backend, onShown }: NotificationPopupProps) {
  const lang = usePublicLanguageCode();
  const [announcement, setAnnouncement] = useState<Announcement | null>(null);
  // react-router's in-app navigate (null outside the published app's router: full navigation then).
  const navigate = useSiteNavigate();
  const navigateRef = useRef(navigate);
  const onShownRef = useRef(onShown);
  useEffect(() => {
    navigateRef.current = navigate;
    onShownRef.current = onShown;
  }, [navigate, onShown]);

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
          if (cancelled || !found) return;
          setAnnouncement({ title: found.title || appName, body: found.body ?? "", kind: found.kind });
          onShownRef.current?.(found.id);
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
      const data = event.data as { type?: string; id?: unknown; kind?: unknown; title?: string; body?: string; url?: unknown } | null;
      if (!data) return;
      if (data.type === "PUSH_RECEIVED") {
        // (A worker from before schema 10 posts no id or kind: an untyped announcement then.)
        setAnnouncement({ title: data.title || appName, body: data.body ?? "", kind: announcementKind(data.kind) });
        onShownRef.current?.(announcementId(data.id));
        return;
      }
      if (data.type !== "NOTIFICATION_CLICK") return;
      // The tapped notification's page of the app (an announcement's link, a reminder's schedule page).
      const path = appPath(data.url);
      if (path && path !== window.location.pathname + window.location.search + window.location.hash) {
        if (navigateRef.current) navigateRef.current(path);
        else window.location.assign(path);
      }
      // An announcement also shows as the popup; a reminder only opens its page. (A worker from
      // before the id was posted sends none: keep showing the popup then.)
      if (data.id === undefined || announcementId(data.id)) {
        setAnnouncement({ title: data.title || appName, body: data.body ?? "", kind: announcementKind(data.kind) });
        onShownRef.current?.(announcementId(data.id));
      }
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
            <AnnouncementKindIcon kind={announcement.kind} className="h-8 w-8" />
          </span>
          {announcement.kind !== "info" && (
            <p data-popup-kind className="mb-1 text-base font-semibold" style={announcement.kind === "urgent" ? { color: URGENT_COLOR } : undefined}>
              {t(KIND_LABEL_KEY[announcement.kind], lang)}
            </p>
          )}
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
