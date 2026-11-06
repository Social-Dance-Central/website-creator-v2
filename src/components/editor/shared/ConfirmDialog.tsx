/**
 * @file ConfirmDialog.tsx
 * @description The editor's "are you sure?" dialog for an action on one item (delete a
 * batch, delete an announcement), on the shared `ui/alert-dialog`. It is open while
 * `target` is set and keeps showing the LAST target while it animates closed, so the
 * title and description never flash empty ("Delete “”?") or switch wording after the
 * owner clears its state in the confirm click. Cancel, Escape and the confirm button
 * all call `onClose`; the confirm button calls `onConfirm(target)` first.
 * Chrome-only (editor).
 */
import { useState, type ReactNode } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export interface ConfirmDialogProps<T> {
  /** The item to confirm the action on; null = closed. */
  target: T | null;
  /** Clears the owner's target (Cancel, Escape, a tap outside, after confirming). */
  onClose: () => void;
  onConfirm: (target: T) => void;
  title: (target: T) => ReactNode;
  description: (target: T) => ReactNode;
  confirmLabel: string;
  cancelLabel: string;
}

export function ConfirmDialog<T>({ target, onClose, onConfirm, title, description, confirmLabel, cancelLabel }: ConfirmDialogProps<T>) {
  // The target on screen: follows `target` while open, and stays during the close animation.
  const [shown, setShown] = useState<T | null>(target);
  if (target !== null && target !== shown) setShown(target);

  return (
    <AlertDialog
      open={target !== null}
      onOpenChange={(open) => { if (!open) onClose(); }}
      onOpenChangeComplete={(open) => { if (!open) setShown(null); }}
    >
      <AlertDialogContent>
        {shown !== null && (
          <>
            <AlertDialogHeader>
              <AlertDialogTitle>{title(shown)}</AlertDialogTitle>
              <AlertDialogDescription>{description(shown)}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{cancelLabel}</AlertDialogCancel>
              <AlertDialogAction onClick={() => { if (target !== null) onConfirm(target); onClose(); }}>
                {confirmLabel}
              </AlertDialogAction>
            </AlertDialogFooter>
          </>
        )}
      </AlertDialogContent>
    </AlertDialog>
  );
}
