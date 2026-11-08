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
 * untyped (info) announcement. It is an AppDialog (focus moves in and is trapped, Escape and a tap outside
 * close it, focus returns, the page behind is inert). Every announcement it shows is reported (`onShown`) so the
 * inbox reloads and never banners it again; closing it ("Got it", the X, Escape, a tap outside) reports it read
 * (`onRead`), so the bell's badge does not count an announcement the attendee just acknowledged. A new announcement
 * arriving while one is on screen replaces it, and the replaced one is reported read too (the attendee had it on
 * screen; it was never bannered). Export-safe; rendered inside the themed root.
 */
import { useEffect, useId, useRef, useState } from "react";
import { X } from "lucide-react";
import { isUuid } from "@shared/uuid";
import { SW_NOTIFICATION_CLICK, SW_PUSH_RECEIVED } from "@shared/sw-messages";
import { announcementKind, type AnnouncementKind } from "@shared/announcement-kinds";
import { AppDialog } from "@/components/public/AppDialog";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { useSiteNavigate } from "@/components/public/SiteNavigateContext";
import { fetchPublishedAnnouncement } from "@/lib/public/attendee-api";
import type { AppBackendPublic } from "@/lib/public/app-backend-public";
import { t } from "@/lib/public/ui-strings";
import { AnnouncementKindIcon, KIND_LABEL_KEY, URGENT_COLOR } from "@/components/public/app-surface";
import { APP_TITLE_CLASS, APP_TITLE_STYLE } from "@/lib/public/festival-style";

interface Announcement {
  /** Unknown for a push from a worker that posts no id. */
  id: string | undefined;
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
  /** The attendee closed the popup of this announcement: it is read. */
  onRead?: (id: string) => void;
}

export function NotificationPopup({ appName, backend, onShown, onRead }: NotificationPopupProps) {
  const lang = usePublicLanguageCode();
  const titleId = useId();
  const [announcement, setAnnouncement] = useState<Announcement | null>(null);
  // react-router's in-app navigate (null outside the published app's router: full navigation then).
  const navigate = useSiteNavigate();
  const navigateRef = useRef(navigate);
  const onShownRef = useRef(onShown);
  const onReadRef = useRef(onRead);
  useEffect(() => {
    navigateRef.current = navigate;
    onShownRef.current = onShown;
    onReadRef.current = onRead;
  }, [navigate, onShown, onRead]);
  // The announcement on screen, read by `show` (which runs in event handlers, outside render).
  const shownRef = useRef<Announcement | null>(null);
  /** Shows `next`, reporting it shown; one it replaces was on screen, so it is read. */
  const showRef = useRef((next: Announcement) => {
    const previous = shownRef.current;
    if (previous?.id && previous.id !== next.id) onReadRef.current?.(previous.id);
    shownRef.current = next;
    setAnnouncement(next);
    onShownRef.current?.(next.id);
  });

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
          showRef.current({ id: found.id, title: found.title || appName, body: found.body ?? "", kind: found.kind });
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
      if (data.type === SW_PUSH_RECEIVED) {
        // (A worker from before schema 10 posts no id or kind: an untyped announcement then.)
        showRef.current({ id: announcementId(data.id), title: data.title || appName, body: data.body ?? "", kind: announcementKind(data.kind) });
        return;
      }
      if (data.type !== SW_NOTIFICATION_CLICK) return;
      // The tapped notification's page of the app (an announcement's link, a reminder's schedule page).
      const path = appPath(data.url);
      if (path && path !== window.location.pathname + window.location.search + window.location.hash) {
        if (navigateRef.current) navigateRef.current(path);
        else window.location.assign(path);
      }
      // An announcement also shows as the popup; a reminder only opens its page. (A worker from
      // before the id was posted sends none: keep showing the popup then.)
      if (data.id === undefined || announcementId(data.id)) {
        showRef.current({ id: announcementId(data.id), title: data.title || appName, body: data.body ?? "", kind: announcementKind(data.kind) });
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
    if (announcement.id) onRead?.(announcement.id);
    shownRef.current = null;
    setAnnouncement(null);
  };
  return (
    <AppDialog onClose={close} labelledBy={titleId} data={{ "data-notification-popup": "" }} className="rounded-2xl p-6">
      <button type="button" onClick={close} aria-label={t("notifyClose", lang)} className="absolute right-3 top-3 p-1 opacity-80 hover:opacity-100">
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
        <h2 id={titleId} className={`mb-3 text-2xl text-primary ${APP_TITLE_CLASS}`} style={APP_TITLE_STYLE}>{announcement.title}</h2>
        {announcement.body && <p className="mb-5 whitespace-pre-line text-base leading-relaxed">{announcement.body}</p>}
        <button type="button" data-autofocus onClick={close} className="rounded-full bg-primary px-10 py-3 text-base font-semibold text-primary-foreground">
          {t("notifyGotIt", lang)}
        </button>
      </div>
    </AppDialog>
  );
}
