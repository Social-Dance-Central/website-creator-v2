/**
 * @file NotificationBell.tsx
 * @description The bell on the app home (Notifications plugin), as in the
 * original festival app's header: on = tap to switch notifications off, off =
 * tap to enable. Shows a short outcome line under it (enabled, blocked, the
 * iPhone "install first" hint) that fades after a few seconds. Export-safe.
 */
import { useEffect } from "react";
import { Bell, BellOff } from "lucide-react";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { t } from "@/lib/public/ui-strings";
import { cn } from "@/lib/utils";
import type { PushNotifications, PushOutcome } from "@/hooks/public/use-push-notifications";

const OUTCOME_KEY: Record<PushOutcome, "notifyEnabled" | "notifyDisabled" | "notifyBlocked" | "notifyFailed" | "notifyInstallFirst"> = {
  enabled: "notifyEnabled",
  disabled: "notifyDisabled",
  blocked: "notifyBlocked",
  failed: "notifyFailed",
  install_first: "notifyInstallFirst",
};

export function NotificationBell({ push }: { push: PushNotifications }) {
  const lang = usePublicLanguageCode();
  const on = push.state === "granted";
  useEffect(() => {
    if (!push.outcome) return;
    const timer = window.setTimeout(push.clearOutcome, push.outcome === "install_first" ? 9000 : 4000);
    return () => {
      window.clearTimeout(timer);
    };
  }, [push.outcome, push.clearOutcome]);
  if (push.state === "unsupported") return null;
  return (
    <div data-notification-bell className="fixed right-3 top-[max(12px,env(safe-area-inset-top))] z-40 flex flex-col items-end gap-2">
      <button
        type="button"
        onClick={() => { void (on ? push.disable() : push.enable()); }}
        disabled={push.busy}
        aria-pressed={on}
        aria-label={on ? t("notifyBellOn", lang) : t("notifyBellOff", lang)}
        title={on ? t("notifyBellOn", lang) : t("notifyBellOff", lang)}
        className={cn(
          "flex h-10 w-10 items-center justify-center rounded-full border shadow-md backdrop-blur-md transition-colors disabled:opacity-60",
          on ? "border-transparent bg-primary text-primary-foreground" : "border-border bg-card/85 text-card-foreground",
        )}
      >
        {on ? <Bell className="h-5 w-5" aria-hidden /> : <BellOff className="h-5 w-5" aria-hidden />}
      </button>
      {push.outcome && (
        <p role="status" className="max-w-[16rem] rounded-xl border border-border bg-card/95 px-3 py-2 text-xs text-card-foreground shadow-lg">
          {t(OUTCOME_KEY[push.outcome], lang)}
        </p>
      )}
    </div>
  );
}
