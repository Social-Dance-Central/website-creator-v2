/**
 * @file NotificationBell.tsx
 * @description The bell on the app home (Notifications plugin): on (Bell) = tap
 * to switch notifications off, off (BellOff) = tap to enable. With the compact
 * app footer it sits in the footer's row of round social buttons and looks like
 * them (portalled into the footer's actions slot, app-footer-slot); otherwise it
 * floats top-right. Either way the on state is
 * told by the icon only, never a primary-colour fill. Shows a short outcome line
 * next to it (enabled, blocked, the iPhone "install first" hint) that fades
 * after a few seconds. The editor preview draws it still, in the off state
 * (PREVIEW_PUSH), since the plugin itself never runs there. Export-safe.
 */
import { useEffect, useId } from "react";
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

const noop = () => Promise.resolve();

/** A still, off-state bell for the editor preview: shows where it goes, does nothing. */
export const PREVIEW_PUSH: PushNotifications = {
  state: "default",
  shouldPrompt: false,
  isIosNonStandalone: false,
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
  const bell = (
    <div
      data-notification-bell
      className={inFooter
        ? "relative"
        : "fixed right-3 top-[max(12px,env(safe-area-inset-top))] z-40 flex flex-col items-end gap-2"}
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
      {push.outcome && (
        <p
          role="status"
          className={`${inFooter ? "absolute bottom-full right-0 mb-2 w-max " : ""}max-w-[16rem] rounded-xl border border-border bg-card/95 px-3 py-2 text-xs text-card-foreground shadow-lg`}
        >
          {t(OUTCOME_KEY[push.outcome], lang)}
        </p>
      )}
    </div>
  );
  // In the footer: nothing until the footer's slot has mounted (no floating flash).
  if (inFooter) return slot.element ? createPortal(bell, slot.element) : null;
  return bell;
}
