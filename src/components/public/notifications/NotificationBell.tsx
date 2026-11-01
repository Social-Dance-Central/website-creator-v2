/**
 * @file NotificationBell.tsx
 * @description The bell on the app home (Notifications plugin): on (Bell) = tap
 * to switch notifications off, off (BellOff) = tap to enable. With the compact
 * app footer it sits in the footer's row of round social buttons and looks like
 * them (portalled into the footer's actions slot, app-footer-slot); otherwise it
 * floats top-right. Either way the on state is
 * told by the icon only, never a primary-colour fill. After a tap a short
 * outcome bubble (enabled, blocked, the iPhone "install first" hint) shows for a
 * few seconds as a Base UI anchored toast (positioning, collision handling, the
 * arrow, auto-dismiss and the live-region announcement come from the library),
 * in the app's own look (page background, heading colour, hairline border, the
 * glass menu's shadow) at 16px for readability. In the footer it sits above the
 * bell, opening rightwards (align start) over the other icons. The editor preview draws it still, in the off state
 * (PREVIEW_PUSH), since the plugin itself never runs there. Export-safe.
 */
import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { Toast } from "@base-ui/react/toast";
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
          <Toast.Positioner key={toast.id} toast={toast} className="z-50">
            <Toast.Root toast={toast} data-notification-outcome className={BUBBLE_CLASS} style={BUBBLE_STYLE}>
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
  // Each outcome becomes one anchored toast on the bell (the hook's outcome is only the trigger).
  const [toasts] = useState(() => Toast.createToastManager());
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [themeRoot, setThemeRoot] = useState<HTMLElement | null>(null);
  const { outcome, clearOutcome } = push;
  // The toasts portal into the themed root so they keep the site's colours and fonts.
  const slotElement = slot?.element ?? null;
  useEffect(() => {
    setThemeRoot(buttonRef.current?.closest<HTMLElement>("[data-theme-root]") ?? null);
  }, [supported, inFooter, slotElement]);
  useEffect(() => {
    // Waits for the button (in the footer it mounts once the slot exists) so the toast has its anchor.
    if (!outcome || !buttonRef.current) return;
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
  }, [outcome, clearOutcome, toasts, lang, inFooter, slotElement]);
  if (!supported) return null;
  const label = on ? t("notifyBellOn", lang) : t("notifyBellOff", lang);
  const bell = (
    <div
      data-notification-bell
      className={inFooter ? undefined : "fixed right-3 top-[max(12px,env(safe-area-inset-top))] z-40"}
    >
      <button
        ref={buttonRef}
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
    </div>
  );
  return (
    <>
      {/* In the footer: nothing until the footer's slot has mounted (no floating flash). */}
      {inFooter ? (slot.element ? createPortal(bell, slot.element) : null) : bell}
      <Toast.Provider toastManager={toasts} limit={1}>
        <OutcomeToasts container={themeRoot} />
      </Toast.Provider>
    </>
  );
}
