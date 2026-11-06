/**
 * @file AppDialog.tsx
 * @description The ONE modal dialog of the festival app's overlays (the announcement
 * popup and the Accounts sheet), on Base UI's Dialog: focus moves in when it opens and
 * is trapped inside, Tab cycles within it, Escape and a tap outside close it, focus
 * returns to whatever had it before, and the page behind is inert (hidden from
 * assistive technology and not tabbable). It is portalled into the page's themed root
 * (`[data-theme-root]`) so the site's colours and fonts apply, and drawn in the app's
 * own surface look (the page background, heading colour, hairline border, 16px text).
 * Two app dialogs never stack: the one opened last is shown, and the earlier one
 * returns when it closes (its state lives in its owner, so nothing is lost). Mount it
 * only while it should be shown. Export-safe (Base UI is already in the public bundle).
 */
import { useEffect, useId, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { APP_SURFACE_STYLE } from "@/components/public/app-surface";
import { APP_Z } from "@/components/public/app-layers";

/** Above the floating app buttons, the inbox and the banners (app-layers.ts). */
const DIALOG_Z = APP_Z.dialog;

/** The dialogs mounted now, oldest first: only the last is open (two modals never stack). */
let stack: string[] = [];
const listeners = new Set<() => void>();
/** Tell every mounted AppDialog that the stack changed. */
const emit = () => {
  for (const l of listeners) l();
};
/** useSyncExternalStore subscription to the dialog stack. */
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
/** useSyncExternalStore snapshot of the dialog stack (a new array on every change). */
const snapshot = () => stack;

export interface AppDialogProps {
  /** Closes the dialog (Escape, a tap outside, the owner's own close buttons). */
  onClose: () => void;
  /** The accessible name when the dialog has no visible title element (else `labelledBy`). */
  label?: string;
  /** The id of the visible title element inside the dialog. */
  labelledBy?: string;
  /** `sheet` sits at the bottom edge on a phone (the account sheet); `centre` is centred. */
  placement?: "sheet" | "centre";
  /** Classes of the dialog box (width, padding, radius, overflow); the app surface is applied. */
  className?: string;
  /** Extra style of the dialog box, over the app surface. */
  style?: CSSProperties;
  /** Data attributes of the dialog box, e.g. `{ "data-account-sheet": "" }`. */
  data?: Record<`data-${string}`, string | true>;
  children: ReactNode;
}

/** The festival app's modal dialog (see the file header); mount it only while it should be shown. */
export function AppDialog({ onClose, label, labelledBy, placement = "centre", className = "", style, data, children }: AppDialogProps) {
  const id = useId();
  const sentinel = useRef<HTMLSpanElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  // Who had focus when this dialog was mounted (read in render: a field's `autoFocus` inside the dialog
  // moves focus during the commit, before the dialog could look), so closing returns there.
  const [opener] = useState(() => (typeof document === "undefined" ? null : document.activeElement));
  // undefined until the themed root is looked up (so the dialog never flashes unthemed in the body).
  const [container, setContainer] = useState<HTMLElement | null | undefined>(undefined);
  useEffect(() => {
    setContainer(sentinel.current?.closest<HTMLElement>("[data-theme-root]") ?? null);
  }, []);
  useEffect(() => {
    stack = [...stack, id];
    emit();
    return () => {
      stack = stack.filter((x) => x !== id);
      emit();
    };
  }, [id]);
  const current = useSyncExternalStore(subscribe, snapshot, snapshot);
  const open = container !== undefined && current[current.length - 1] === id;

  return (
    <>
      <span ref={sentinel} hidden />
      <Dialog.Root
        open={open}
        onOpenChange={(next) => {
          if (!next) onClose();
        }}
      >
        <Dialog.Portal container={container ?? undefined}>
          <Dialog.Backdrop className={`fixed inset-0 ${DIALOG_Z} bg-black/60`} />
          <Dialog.Viewport
            className={`fixed inset-0 ${DIALOG_Z} flex justify-center px-3 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 ${placement === "sheet" ? "items-end sm:items-center" : "items-center"}`}
          >
            <Dialog.Popup
              ref={popup}
              {...data}
              aria-label={label}
              aria-labelledby={labelledBy}
              // The first field (or the element marked data-autofocus) takes focus; else the first tabbable.
              finalFocus={() => (opener instanceof HTMLElement && opener !== document.body && opener.isConnected ? opener : true)}
              initialFocus={() => popup.current?.querySelector<HTMLElement>("[data-autofocus], input") ?? true}
              className={`relative w-full max-w-sm outline-none ${className}`}
              style={{ ...APP_SURFACE_STYLE, ...style }}
            >
              {children}
            </Dialog.Popup>
          </Dialog.Viewport>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
