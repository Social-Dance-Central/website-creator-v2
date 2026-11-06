/**
 * @file AccountButton.tsx
 * @description The account button on the app home (Accounts plugin): opens the
 * sign-in sheet, or the signed-in account. With the compact app footer it sits
 * in the footer's row of round social buttons, right after the notifications bell,
 * and looks like them (portalled into the footer's actions slot, app-footer-slot);
 * otherwise it floats top-right (beside the floating bell when there is one). The
 * signed-in state is told by the icon only, never a primary-colour fill. The
 * editor preview draws it still (`onOpen` omitted). Export-safe.
 */
import { useEffect, useId } from "react";
import { createPortal } from "react-dom";
import { CircleUserRound, UserRoundCheck } from "lucide-react";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { t, tf } from "@/lib/public/ui-strings";
import { APP_FOOTER_ICON_CLASS, APP_FOOTER_ICON_STYLE } from "@/components/public/AppFooter";
import { useAppFooterSlot } from "@/components/public/app-footer-slot";
import { APP_Z } from "@/components/public/app-layers";
import type { AttendeeAccount } from "@/lib/public/attendee-account";

interface AccountButtonProps {
  account: AttendeeAccount | null;
  /** Omitted in the editor preview: the button does nothing there. */
  onOpen?: () => void;
  /** The notifications bell floats top-right too: sit to its left. */
  besideBell?: boolean;
  /** Whether the account sheet it opens is showing (`aria-expanded`, as on the bell). */
  open?: boolean;
}

export function AccountButton({ account, onOpen, besideBell = false, open = false }: AccountButtonProps) {
  const lang = usePublicLanguageCode();
  const id = useId();
  const slot = useAppFooterSlot();
  const inFooter = slot?.available === true;
  const slotWant = slot?.want;
  const slotUnwant = slot?.unwant;
  useEffect(() => {
    if (!inFooter) return;
    slotWant?.(id);
    return () => { slotUnwant?.(id); };
  }, [inFooter, slotWant, slotUnwant, id]);
  const label = account ? tf("accountButtonSignedIn", lang, { name: account.displayName || account.email }) : t("accountButton", lang);
  const button = (
    <div
      data-account-button
      className={inFooter ? undefined : `fixed top-[max(12px,env(safe-area-inset-top))] ${APP_Z.floating} ${besideBell ? "right-[3.75rem]" : "right-3"}`}
    >
      <button
        type="button"
        onClick={onOpen}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={label}
        title={label}
        className={inFooter
          ? APP_FOOTER_ICON_CLASS
          : "flex h-10 w-10 items-center justify-center rounded-full border border-border bg-card/85 text-card-foreground shadow-md backdrop-blur-md transition-colors [&_svg]:h-5 [&_svg]:w-5"}
        style={inFooter ? APP_FOOTER_ICON_STYLE : undefined}
      >
        {account ? <UserRoundCheck aria-hidden /> : <CircleUserRound aria-hidden />}
      </button>
    </div>
  );
  // In the footer: nothing until the footer's slot has mounted (no floating flash).
  if (inFooter) return slot.element ? createPortal(button, slot.element) : null;
  return button;
}
