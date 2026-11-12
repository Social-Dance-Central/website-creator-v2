/**
 * @file InAppBanners.tsx
 * @description The in-app banners of the Notifications plugin, stacked at the top of
 * the app (below the safe area), in the app's own look at 16px (app-surface.tsx):
 *
 * - session reminders of the in-app fallback (use-in-app-reminders: this device's push
 *   is off, a bookmarked session starts within 10 minutes): "Starting soon", the
 *   session, "Starts at 18:00 · Room 1". A tap opens the session's schedule page.
 * - the ONE "new announcement" banner (use-announcement-inbox: shown on app open or
 *   return to the foreground when something unread was published since): its type
 *   icon, "New announcement" (or its type) and the newest title. A tap opens the inbox.
 *
 * Each has its own dismiss button; nothing hides on its own, and a reminder is removed
 * once its session starts. Export-safe.
 */
import { Clock, X } from "lucide-react";
import type { ReminderEntry } from "@shared/reminder-plan";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { useSiteNavigate } from "@/components/public/SiteNavigateContext";
import { t } from "@/lib/public/ui-strings";
import type { PublishedAnnouncement } from "@/lib/public/attendee-api";
import { APP_SURFACE_STYLE, AnnouncementKindIcon, announcementMark } from "@/components/public/app-surface";
import { APP_Z } from "@/components/public/app-layers";
import { APP_ITEM_TITLE_CLASS, APP_ITEM_TITLE_STYLE } from "@/lib/public/festival-style";

const ROW = "flex w-full items-stretch overflow-hidden rounded-2xl text-left";
const TAP = "flex min-w-0 flex-1 items-start gap-3 py-3 pl-4 pr-1 text-left focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--accent)]";
const CLOSE = "flex w-12 shrink-0 items-center justify-center hover:opacity-70";

export interface InAppBannersProps {
  reminders: readonly ReminderEntry[];
  onDismissReminder: (key: string) => void;
  announcement: PublishedAnnouncement | null;
  onOpenAnnouncement: () => void;
  onDismissAnnouncement: () => void;
}

export function InAppBanners({ reminders, onDismissReminder, announcement, onOpenAnnouncement, onDismissAnnouncement }: InAppBannersProps) {
  const lang = usePublicLanguageCode();
  const mark = announcement ? announcementMark(announcement, lang) : null;
  const navigate = useSiteNavigate();
  if (reminders.length === 0 && !announcement) return null;
  const openReminder = (entry: ReminderEntry) => {
    onDismissReminder(entry.key);
    const here = window.location.pathname;
    if (entry.url === here) return;
    if (navigate) navigate(entry.url);
    else window.location.assign(entry.url);
  };
  return (
    <div data-in-app-banners className={`pointer-events-none fixed inset-x-0 top-0 ${APP_Z.banner} flex flex-col items-center gap-2 px-3 pt-[max(12px,env(safe-area-inset-top))]`}>
      {reminders.map((entry) => (
        <div key={entry.key} data-in-app-reminder role="status" className={`${ROW} pointer-events-auto max-w-md`} style={APP_SURFACE_STYLE}>
          <button type="button" className={TAP} onClick={() => { openReminder(entry); }}>
            <Clock aria-hidden className="mt-0.5 h-6 w-6 shrink-0" />
            <span className="min-w-0 flex-1">
              <span className="block text-base font-semibold leading-snug opacity-80">{t("notifyReminderBanner", lang)}</span>
              <span className={`block text-base ${APP_ITEM_TITLE_CLASS}`} style={APP_ITEM_TITLE_STYLE}>{entry.title}</span>
              <span className="block text-base leading-snug" style={{ color: "var(--text-color)" }}>{entry.body}</span>
            </span>
          </button>
          <button type="button" className={CLOSE} aria-label={t("notifyClose", lang)} onClick={() => { onDismissReminder(entry.key); }}>
            <X aria-hidden className="h-5 w-5" />
          </button>
        </div>
      ))}
      {announcement && (
        <div data-new-announcement-banner data-kind={announcement.kind} role="status" className={`${ROW} pointer-events-auto max-w-md`} style={APP_SURFACE_STYLE}>
          <button type="button" className={TAP} onClick={onOpenAnnouncement}>
            <AnnouncementKindIcon kind={announcement.kind} teamColor={announcement.teamColor} className="mt-0.5 h-6 w-6 shrink-0" />
            <span className="min-w-0 flex-1">
              <span
                className="block text-base font-semibold leading-snug"
                style={mark?.color ? { color: mark.color } : { opacity: 0.8 }}
              >
                {mark ? mark.label : t("notifyNewBanner", lang)}
              </span>
              <span className={`line-clamp-2 block text-base ${APP_ITEM_TITLE_CLASS}`} style={APP_ITEM_TITLE_STYLE}>{announcement.title}</span>
            </span>
          </button>
          <button type="button" className={CLOSE} aria-label={t("notifyClose", lang)} onClick={onDismissAnnouncement}>
            <X aria-hidden className="h-5 w-5" />
          </button>
        </div>
      )}
    </div>
  );
}
