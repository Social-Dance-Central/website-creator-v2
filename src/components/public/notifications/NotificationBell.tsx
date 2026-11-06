/**
 * @file NotificationBell.tsx
 * @description The bell on the app home (Notifications plugin): a tap opens the
 * announcements inbox (AnnouncementInbox, where push is switched on or off), and a
 * badge counts the announcements published since the attendee last opened it. The
 * icon tells whether this phone's notifications are on (Bell) or off (BellOff) —
 * never a primary-colour fill. With the compact app footer it sits first in the
 * footer's row of round social buttons and looks like them (portalled into the
 * footer's actions slot, app-footer-slot); otherwise it floats top-right. The inbox
 * opens toward the free space (above the footer's bell, below the floating one).
 * An enable/disable outcome that happens while the inbox is closed (the first-visit
 * card's Enable) shows for a few seconds as a Base UI anchored toast on the bell
 * (positioning, collision handling, the arrow, auto-dismiss and the live-region
 * announcement come from the library), in the app's own look at 16px; with the inbox
 * open its push row shows the outcome instead. The editor preview draws the bell
 * still, in the off state and without an inbox (PREVIEW_PUSH), since the plugin
 * itself never runs there. Export-safe.
 */
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Toast } from "@base-ui/react/toast";
import { Bell, BellOff } from "lucide-react";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { t, tf } from "@/lib/public/ui-strings";
import { unreadBadgeText } from "@/lib/public/announcement-inbox";
import { APP_FOOTER_ICON_CLASS, APP_FOOTER_ICON_STYLE } from "@/components/public/AppFooter";
import { useAppFooterSlot } from "@/components/public/app-footer-slot";
import type { AnnouncementInbox as InboxState } from "@/hooks/public/use-announcement-inbox";
import type { PushNotifications, PushOutcome } from "@/hooks/public/use-push-notifications";
import { AnnouncementInbox } from "./AnnouncementInbox";
import { APP_SURFACE_STYLE } from "@/components/public/app-surface";
import { APP_Z } from "@/components/public/app-layers";

const OUTCOME_KEY: Record<PushOutcome, "notifyEnabled" | "notifyDisabled" | "notifyBlocked" | "notifyFailed" | "notifyInstallFirst"> = {
  enabled: "notifyEnabled",
  disabled: "notifyDisabled",
  blocked: "notifyBlocked",
  failed: "notifyFailed",
  install_first: "notifyInstallFirst",
};

const BUBBLE_CLASS =
  "w-max max-w-[min(16rem,calc(100vw-1.5rem))] rounded-2xl px-4 py-3 text-base font-medium leading-snug " +
  "transition-[opacity,transform] duration-200 data-[starting-style]:translate-y-1 data-[starting-style]:opacity-0 " +
  "data-[ending-style]:opacity-0 motion-reduce:transition-none";
// The library positions the arrow; this draws it as a bordered square half-tucked under the bubble's edge.
const ARROW_CLASS =
  "h-3 w-3 rotate-45 bg-[var(--background)] border-[color-mix(in_srgb,var(--heading-color)_25%,transparent)] " +
  "data-[side=top]:-bottom-1.5 data-[side=top]:border-b data-[side=top]:border-r " +
  "data-[side=bottom]:-top-1.5 data-[side=bottom]:border-l data-[side=bottom]:border-t";

/** Renders the bell's outcome toasts (inside the bell's Toast.Provider), portalled into the themed root. */
function OutcomeToasts({ container }: { container: HTMLElement | null }) {
  const { toasts } = Toast.useToastManager();
  return (
    <Toast.Portal container={container ?? undefined}>
      <Toast.Viewport>
        {toasts.map((toast) => (
          <Toast.Positioner key={toast.id} toast={toast} className={APP_Z.edge}>
            <Toast.Root toast={toast} data-notification-outcome className={BUBBLE_CLASS} style={APP_SURFACE_STYLE}>
              <Toast.Arrow className={ARROW_CLASS} />
              <Toast.Description />
            </Toast.Root>
          </Toast.Positioner>
        ))}
      </Toast.Viewport>
    </Toast.Portal>
  );
}

const noop = () => Promise.resolve();

/** A still, off-state bell for the editor preview: shows where it goes, does nothing. */
export const PREVIEW_PUSH: PushNotifications = {
  state: "default",
  shouldPrompt: false,
  isIosNonStandalone: false,
  registered: false,
  registration: "off",
  busy: false,
  outcome: null,
  enable: noop,
  disable: noop,
  dismiss: () => undefined,
  clearOutcome: () => undefined,
};

export function NotificationBell({ push, inbox }: { push: PushNotifications; inbox?: InboxState }) {
  const lang = usePublicLanguageCode();
  const on = push.state === "granted";
  const id = useId();
  const slot = useAppFooterSlot();
  const inFooter = slot?.available === true;
  const slotWant = slot?.want;
  const slotUnwant = slot?.unwant;
  // The bell is the inbox's door, so it shows even where push is unsupported (iPhone Safari, old browsers).
  useEffect(() => {
    if (!inFooter) return;
    slotWant?.(id);
    return () => { slotUnwant?.(id); };
  }, [inFooter, slotWant, slotUnwant, id]);
  // Each outcome becomes one anchored toast on the bell (the hook's outcome is only the trigger).
  const [toasts] = useState(() => Toast.createToastManager());
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [themeRoot, setThemeRoot] = useState<HTMLElement | null>(null);
  const { outcome, clearOutcome } = push;
  const inboxOpen = inbox?.open === true;
  // The toasts portal into the themed root so they keep the site's colours and fonts.
  const slotElement = slot?.element ?? null;
  useEffect(() => {
    setThemeRoot(buttonRef.current?.closest<HTMLElement>("[data-theme-root]") ?? null);
  }, [inFooter, slotElement]);
  useEffect(() => {
    // Waits for the button (in the footer it mounts once the slot exists) so the toast has its anchor.
    // With the inbox open, its push row shows the outcome instead.
    if (!outcome || !buttonRef.current || inboxOpen) return;
    toasts.add({
      description: t(OUTCOME_KEY[outcome], lang),
      timeout: outcome === "install_first" ? 9000 : 4000,
      positionerProps: {
        anchor: buttonRef.current,
        side: inFooter ? "top" : "bottom",
        align: inFooter ? "start" : "end",
        sideOffset: 10,
        collisionPadding: 12,
        // Keeps the arrow off the bubble's rounded corners.
        arrowPadding: 18,
      },
    });
    clearOutcome();
  }, [outcome, clearOutcome, toasts, lang, inFooter, slotElement, inboxOpen]);
  const badge = unreadBadgeText(inbox?.unread ?? 0);
  const label = badge ? tf("notifyInboxUnread", lang, { count: badge }) : t("notifyInboxTitle", lang);
  const bell = (
    <div
      data-notification-bell
      className={inFooter ? "relative" : `fixed right-3 top-[max(12px,env(safe-area-inset-top))] ${APP_Z.floating}`}
    >
      <button
        ref={buttonRef}
        type="button"
        onClick={() => { inbox?.setOpen(!inbox.open); }}
        aria-haspopup={inbox ? "dialog" : undefined}
        aria-expanded={inbox ? inbox.open : undefined}
        aria-label={label}
        title={label}
        data-push-on={on ? "true" : "false"}
        className={inFooter
          ? `${APP_FOOTER_ICON_CLASS} relative`
          : "relative flex h-10 w-10 items-center justify-center rounded-full border border-border bg-card/85 text-card-foreground shadow-md backdrop-blur-md transition-colors [&_svg]:h-5 [&_svg]:w-5"}
        style={inFooter ? APP_FOOTER_ICON_STYLE : undefined}
      >
        {on ? <Bell aria-hidden /> : <BellOff aria-hidden />}
        {badge && (
          <span
            data-unread-badge
            aria-hidden
            className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[11px] font-bold leading-none"
            style={{ backgroundColor: "var(--accent)", color: "var(--accent-foreground)", boxShadow: "0 0 0 2px var(--background)" }}
          >
            {badge}
          </span>
        )}
      </button>
    </div>
  );
  return (
    <>
      {/* In the footer: nothing until the footer's slot has mounted (no floating flash). */}
      {inFooter ? (slot.element ? createPortal(bell, slot.element) : null) : bell}
      {inbox && <AnnouncementInbox inbox={inbox} push={push} bell={buttonRef} inFooter={inFooter} />}
      <Toast.Provider toastManager={toasts} limit={1}>
        <OutcomeToasts container={themeRoot} />
      </Toast.Provider>
    </>
  );
}
