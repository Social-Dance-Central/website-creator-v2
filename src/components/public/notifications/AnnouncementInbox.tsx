/**
 * @file AnnouncementInbox.tsx
 * @description The announcements inbox the bell opens (Notifications plugin): the
 * push on/off row on top (this phone's notifications, with the same outcome messages
 * the bell used to show: enabled, blocked, the iPhone "add to Home Screen first" hint),
 * then every PUBLISHED announcement, newest first, with its type icon, title, message,
 * link and relative time; the ones that were unread when the inbox opened are marked
 * "New". It reads without any session or push permission, so attendees who said "Not
 * now", block notifications or use Safari on iPhone still see every announcement.
 *
 * A Base UI popover anchored to the bell, opening toward the free space (above the
 * compact footer's bell, below the floating one; the library flips it when the other
 * side has more room and caps its height to the space left), or — on a screen without
 * the bell (a sub-page the "new announcement" banner was tapped on) — dropping from the
 * top centre. Escape, the close button and a tap outside close it; the bell toggles
 * it. In the app's own look (app-surface.tsx) at 16px, portalled into the themed root.
 * Export-safe.
 */
import { useEffect, useRef, useState, type RefObject } from "react";
import { Popover } from "@base-ui/react/popover";
import { Bell, BellOff, ExternalLink, X } from "lucide-react";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { useSiteNavigate } from "@/components/public/SiteNavigateContext";
import { t } from "@/lib/public/ui-strings";
import { isUnread, relativeTime } from "@/lib/public/announcement-inbox";
import type { PublishedAnnouncement } from "@/lib/public/attendee-api";
import type { AnnouncementInbox as InboxState } from "@/hooks/public/use-announcement-inbox";
import type { PushNotifications, PushOutcome } from "@/hooks/public/use-push-notifications";
import { APP_HAIRLINE, APP_SURFACE_STYLE, AnnouncementKindIcon, KIND_LABEL_KEY, URGENT_COLOR } from "@/components/public/app-surface";
import { APP_Z } from "@/components/public/app-layers";

const OUTCOME_KEY: Record<PushOutcome, "notifyEnabled" | "notifyDisabled" | "notifyBlocked" | "notifyFailed" | "notifyInstallFirst"> = {
  enabled: "notifyEnabled",
  disabled: "notifyDisabled",
  blocked: "notifyBlocked",
  failed: "notifyFailed",
  install_first: "notifyInstallFirst",
};

/** The round icon-and-label buttons of the inbox: outlined in the heading colour, never a primary fill. */
const OUTLINE_BUTTON =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded-full px-4 text-base font-semibold " +
  "transition-opacity hover:opacity-80 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 " +
  "focus-visible:outline-[var(--accent)]";
const OUTLINE_STYLE = { border: "1px solid color-mix(in srgb, var(--heading-color) 35%, transparent)", color: "var(--heading-color)" };

/** A link of this app as a path, or null (an https link elsewhere opens in the browser). */
function appPath(url: string): string | null {
  if (!url.startsWith("/")) return null;
  try {
    const resolved = new URL(url, window.location.origin);
    return resolved.origin === window.location.origin ? resolved.pathname + resolved.search + resolved.hash : null;
  } catch {
    return null;
  }
}

/** This phone's notifications: state by icon (Bell / BellOff), the hint, and one outlined button. */
function PushRow({ push }: { push: PushNotifications }) {
  const lang = usePublicLanguageCode();
  const [message, setMessage] = useState<PushOutcome | null>(null);
  const { outcome, clearOutcome } = push;
  // While the inbox is open the outcome shows here (the bell's bubble would sit under the popover).
  useEffect(() => {
    if (!outcome) return;
    setMessage(outcome);
    clearOutcome();
  }, [outcome, clearOutcome]);
  const on = push.state === "granted";
  // Safari on iPhone has no push outside the installed app: the button explains how to get it.
  const unsupported = push.state === "unsupported" && !push.isIosNonStandalone;
  const hint = on
    ? t("notifyPushOnHint", lang)
    : push.isIosNonStandalone
      ? t("notifyInstallFirst", lang)
      : unsupported
        ? t("notifyPushUnsupported", lang)
        : push.state === "denied"
          ? t("notifyBlocked", lang)
          : t("notifyPushOffHint", lang);
  return (
    <div data-inbox-push className="flex flex-col gap-3 px-4 py-4" style={{ borderBottom: `1px solid ${APP_HAIRLINE}` }}>
      <div className="flex items-start gap-3">
        <span className="mt-0.5 shrink-0 [&_svg]:h-6 [&_svg]:w-6" aria-hidden>
          {on ? <Bell /> : <BellOff />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-base font-bold leading-snug">{on ? t("notifyPushOn", lang) : t("notifyPushOff", lang)}</p>
          <p className="mt-1 text-base leading-snug opacity-80">{hint}</p>
        </div>
      </div>
      {!unsupported && (
        <button
          type="button"
          className={`${OUTLINE_BUTTON} self-start`}
          style={OUTLINE_STYLE}
          disabled={push.busy}
          onClick={() => { void (on ? push.disable() : push.enable()); }}
        >
          {on ? <BellOff aria-hidden className="h-5 w-5" /> : <Bell aria-hidden className="h-5 w-5" />}
          {on ? t("notifyTurnOff", lang) : push.busy ? t("notifyEnabling", lang) : t("notifyTurnOn", lang)}
        </button>
      )}
      <p data-inbox-push-outcome role="status" aria-live="polite" className={message ? "text-base font-medium leading-snug" : "sr-only"}>
        {message ? t(OUTCOME_KEY[message], lang) : ""}
      </p>
    </div>
  );
}

function AnnouncementRow({ a, isNew, now, onNavigate }: { a: PublishedAnnouncement; isNew: boolean; now: number; onNavigate: () => void }) {
  const lang = usePublicLanguageCode();
  const navigate = useSiteNavigate();
  const path = a.url ? appPath(a.url) : null;
  const kindLabel = a.kind === "info" ? null : t(KIND_LABEL_KEY[a.kind], lang);
  return (
    <li data-inbox-item data-kind={a.kind} className="flex gap-3 px-4 py-4" style={{ borderTop: `1px solid ${APP_HAIRLINE}` }}>
      <AnnouncementKindIcon kind={a.kind} className="mt-0.5 h-6 w-6 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 text-base leading-snug">
          {isNew && (
            <span className="inline-flex items-center gap-1.5 font-semibold" style={{ color: "var(--accent)" }}>
              <span aria-hidden className="h-2 w-2 rounded-full" style={{ backgroundColor: "var(--accent)" }} />
              {t("notifyInboxNew", lang)}
            </span>
          )}
          {kindLabel && (
            <span className="font-semibold" style={a.kind === "urgent" ? { color: URGENT_COLOR } : undefined}>{kindLabel}</span>
          )}
          <time dateTime={a.publishAt} className="opacity-70">{relativeTime(a.publishAt, lang, now)}</time>
        </p>
        <h3 className="mt-1 text-lg font-bold leading-snug" style={{ fontFamily: "var(--font-heading)" }}>{a.title}</h3>
        {a.body && <p className="mt-1 whitespace-pre-line text-base leading-relaxed" style={{ color: "var(--text-color)" }}>{a.body}</p>}
        {a.url && (
          <a
            href={a.url}
            {...(path ? {} : { target: "_blank", rel: "noopener noreferrer" })}
            className={`${OUTLINE_BUTTON} mt-3`}
            style={OUTLINE_STYLE}
            onClick={(event) => {
              if (!path) return;
              onNavigate();
              if (navigate) {
                event.preventDefault();
                navigate(path);
              }
            }}
          >
            {t("notifyOpenLink", lang)}
            {!path && <ExternalLink aria-hidden className="h-4 w-4" />}
          </a>
        )}
      </div>
    </li>
  );
}

/** Where the inbox hangs when the screen has no bell: the top centre, below the safe area. */
const TOP_CENTRE = {
  getBoundingClientRect: () => {
    const x = window.innerWidth / 2;
    return { x, y: 12, left: x, right: x, top: 12, bottom: 12, width: 0, height: 0, toJSON: () => ({}) } as DOMRect;
  },
};

export interface AnnouncementInboxProps {
  inbox: InboxState;
  push: PushNotifications;
  /** The bell (the anchor and toggle); null on a screen without one. */
  bell: RefObject<HTMLButtonElement | null> | null;
  /** The bell sits in the compact footer (open upward) rather than floating top-right. */
  inFooter: boolean;
}

export function AnnouncementInbox({ inbox, push, bell, inFooter }: AnnouncementInboxProps) {
  const lang = usePublicLanguageCode();
  const sentinel = useRef<HTMLSpanElement>(null);
  const [themeRoot, setThemeRoot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setThemeRoot(sentinel.current?.closest<HTMLElement>("[data-theme-root]") ?? null);
  }, []);
  // One "now" per opening, so the relative times do not re-render on every tick.
  const [openedAt, setOpenedAt] = useState(0);
  useEffect(() => {
    if (inbox.open) setOpenedAt(Date.now());
  }, [inbox.open]);
  const { items, failed, readBefore, seen, setOpen } = inbox;
  return (
    <>
      <span ref={sentinel} hidden />
      <Popover.Root
        open={inbox.open}
        onOpenChange={(next, details) => {
          // The bell toggles the inbox itself: its press is not an "outside" press.
          const target = (details.event as Event | undefined)?.target;
          if (!next && bell?.current && target instanceof Node && bell.current.contains(target)) return;
          setOpen(next);
        }}
      >
        <Popover.Portal container={themeRoot ?? undefined}>
          <Popover.Positioner
            className={APP_Z.inbox}
            anchor={bell ?? TOP_CENTRE}
            positionMethod="fixed"
            side={bell ? (inFooter ? "top" : "bottom") : "bottom"}
            align={bell ? (inFooter ? "start" : "end") : "center"}
            sideOffset={10}
            collisionPadding={12}
          >
            <Popover.Popup
              data-announcement-inbox
              className="flex max-h-[min(36rem,var(--available-height))] w-[min(24rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-2xl text-base outline-none transition-[opacity,transform] duration-200 data-[starting-style]:translate-y-1 data-[starting-style]:opacity-0 data-[ending-style]:opacity-0 motion-reduce:transition-none"
              style={APP_SURFACE_STYLE}
              finalFocus={bell ?? true}
            >
              <div className="flex items-center justify-between gap-3 px-4 pb-2 pt-4">
                <Popover.Title className="text-xl font-bold leading-tight" style={{ fontFamily: "var(--font-heading)" }}>
                  {t("notifyInboxTitle", lang)}
                </Popover.Title>
                <Popover.Close aria-label={t("notifyClose", lang)} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full hover:opacity-70">
                  <X aria-hidden className="h-5 w-5" />
                </Popover.Close>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                <PushRow push={push} />
                {items === null && !failed && <p className="px-4 py-5 text-base opacity-80">{t("notifyInboxLoading", lang)}</p>}
                {failed && <p role="alert" className="px-4 py-5 text-base">{t("notifyInboxError", lang)}</p>}
                {items !== null && items.length === 0 && !failed && <p className="px-4 py-5 text-base opacity-80">{t("notifyInboxEmpty", lang)}</p>}
                {items !== null && items.length > 0 && (
                  <ul aria-label={t("notifyInboxTitle", lang)} className="-mt-px">
                    {items.map((a) => (
                      <AnnouncementRow key={a.id} a={a} isNew={isUnread(a, readBefore, seen)} now={openedAt || Date.now()} onNavigate={() => { setOpen(false); }} />
                    ))}
                  </ul>
                )}
              </div>
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    </>
  );
}
