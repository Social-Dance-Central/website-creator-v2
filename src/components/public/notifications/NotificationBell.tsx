/**
 * @file NotificationBell.tsx
 * @description The bell on the app home (Notifications plugin): on (Bell) = tap
 * to switch notifications off, off (BellOff) = tap to enable. With the compact
 * app footer it sits in the footer's row of round social buttons and looks like
 * them (portalled into the footer's actions slot, app-footer-slot); otherwise it
 * floats top-right. Either way the on state is
 * told by the icon only, never a primary-colour fill. After a tap a short
 * outcome bubble (enabled, blocked, the iPhone "install first" hint) shows for a
 * few seconds, in the app's own look (page background, heading colour, hairline
 * border, the glass menu's shadow) at 16px for readability. In the footer it
 * sits above the icon row, opening rightwards from the bell (first in the row)
 * with a tail pointing at it. The editor preview draws it still, in the off state
 * (PREVIEW_PUSH), since the plugin itself never runs there. Export-safe.
 */
import { useEffect, useId, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { Bell, BellOff } from "lucide-react";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { t } from "@/lib/public/ui-strings";
import { APP_FOOTER_ICON_CLASS, APP_FOOTER_ICON_STYLE } from "@/components/public/AppFooter";
import { useAppFooterSlot } from "@/components/public/app-footer-slot";
import type { PushNotifications, PushOutcome } from "@/hooks/public/use-push-notifications";

const OUTCOME_KEY: Record<PushOutcome, "notifyEnabled" | "notifyDisabled" | "notifyBlocked" | "notifyFailed" | "notifyInstallFirst"> = {
  enabled: "notifyEnabled",
  disabled: "notifyDisabled",
  blocked: "notifyBlocked",
  failed: "notifyFailed",
  install_first: "notifyInstallFirst",
};

// The outcome bubble: the app's look (cf. the glass menu pills and footer buttons), solid for contrast.
const BUBBLE_STYLE: CSSProperties = {
  backgroundColor: "var(--background)",
  color: "var(--heading-color)",
  border: "1px solid color-mix(in srgb, var(--heading-color) 25%, transparent)",
  boxShadow: "0 6px 20px rgba(0,0,0,0.35)",
};
const BUBBLE_WIDTH = "min(16rem, 100vw - 3rem)";
const BUBBLE_CLASS =
  "rounded-2xl px-4 py-3 text-base font-medium leading-snug animate-in fade-in slide-in-from-bottom-1 duration-200 motion-reduce:animate-none";

const noop = () => Promise.resolve();

/** A still, off-state bell for the editor preview: shows where it goes, does nothing. */
export const PREVIEW_PUSH: PushNotifications = {
  state: "default",
  shouldPrompt: false,
  isIosNonStandalone: false,
  registered: false,
  busy: false,
  outcome: null,
  enable: noop,
  disable: noop,
  dismiss: () => undefined,
  clearOutcome: () => undefined,
};

export function NotificationBell({ push }: { push: PushNotifications }) {
  const lang = usePublicLanguageCode();
  const on = push.state === "granted";
  const id = useId();
  const slot = useAppFooterSlot();
  const inFooter = slot?.available === true;
  const supported = push.state !== "unsupported";
  const slotWant = slot?.want;
  const slotUnwant = slot?.unwant;
  useEffect(() => {
    if (!inFooter || !supported) return;
    slotWant?.(id);
    return () => { slotUnwant?.(id); };
  }, [inFooter, supported, slotWant, slotUnwant, id]);
  useEffect(() => {
    if (!push.outcome) return;
    const timer = window.setTimeout(push.clearOutcome, push.outcome === "install_first" ? 9000 : 4000);
    return () => {
      window.clearTimeout(timer);
    };
  }, [push.outcome, push.clearOutcome]);
  if (!supported) return null;
  const label = on ? t("notifyBellOn", lang) : t("notifyBellOff", lang);
  const message = push.outcome ? t(OUTCOME_KEY[push.outcome], lang) : null;
  const bell = (
    <div
      data-notification-bell
      // In the footer the wrapper stays unpositioned so the bubble lays out against the whole icon row.
      className={inFooter ? undefined : "fixed right-3 top-[max(12px,env(safe-area-inset-top))] z-40 flex flex-col items-end gap-2"}
    >
      <button
        type="button"
        onClick={() => { void (on ? push.disable() : push.enable()); }}
        disabled={push.busy}
        aria-pressed={on}
        aria-label={label}
        title={label}
        className={inFooter
          ? `${APP_FOOTER_ICON_CLASS} disabled:opacity-60`
          : "flex h-10 w-10 items-center justify-center rounded-full border border-border bg-card/85 text-card-foreground shadow-md backdrop-blur-md transition-colors disabled:opacity-60 [&_svg]:h-5 [&_svg]:w-5"}
        style={inFooter ? APP_FOOTER_ICON_STYLE : undefined}
      >
        {on ? <Bell aria-hidden /> : <BellOff aria-hidden />}
      </button>
      {message && (inFooter ? (
        <>
          {/* Above the row, left edge on the bell (first in the row) so it opens rightwards;
              it may run 12px past the last icon into the footer's padding, and only moves
              left of the bell when the row is too short for it (few socials). */}
          <p
            role="status"
            className={`absolute bottom-full z-20 mb-3 ${BUBBLE_CLASS}`}
            style={{ ...BUBBLE_STYLE, width: BUBBLE_WIDTH, left: `min(0px, calc(100% + 0.75rem - ${BUBBLE_WIDTH}))` }}
          >
            {message}
          </p>
          {/* Tail over the bubble's bottom edge, centred on the bell (first 40px button of the row). */}
          <span
            aria-hidden
            className="absolute bottom-full left-[14px] z-20 mb-1.5 h-3 w-3 rotate-45 animate-in fade-in duration-200 motion-reduce:animate-none"
            style={{
              backgroundColor: BUBBLE_STYLE.backgroundColor,
              borderRight: BUBBLE_STYLE.border,
              borderBottom: BUBBLE_STYLE.border,
            }}
          />
        </>
      ) : (
        <p role="status" className={`max-w-[min(20rem,calc(100vw-1.5rem))] ${BUBBLE_CLASS}`} style={BUBBLE_STYLE}>
          {message}
        </p>
      ))}
    </div>
  );
  // In the footer: nothing until the footer's slot has mounted (no floating flash).
  if (inFooter) return slot.element ? createPortal(bell, slot.element) : null;
  return bell;
}
