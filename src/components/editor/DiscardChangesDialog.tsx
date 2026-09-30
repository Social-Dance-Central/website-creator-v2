/**
 * @file DiscardChangesDialog.tsx
 * @description Confirmation for the "discard unsaved changes" escape hatch shown
 * when a collab save has been wedged (see `useDiscardEscapeHatch` +
 * `CollabState.discardUnsyncedChanges`). Confirming permanently deletes the
 * unsaved local edits for the current page and reloads the last server-saved
 * version — irreversible, so it is gated behind this dialog with a destructive
 * confirm and a non-destructive default focus.
 */

import { useRef } from "react";
import { useTranslation } from "react-i18next";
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
import { AlertTriangle } from "lucide-react";

interface DiscardChangesDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Runs the discard-and-reload action. */
  onConfirm: () => void;
}

export function DiscardChangesDialog({
  open,
  onOpenChange,
  onConfirm,
}: DiscardChangesDialogProps) {
  const { t } = useTranslation("editor");

  // Focus the container (not a button) on open so the destructive action isn't
  // pre-focused. The popup div has tabIndex -1 (accepts focus, no visible ring).
  const popupRef = useRef<HTMLDivElement>(null);

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent
        ref={popupRef}
        initialFocus={popupRef}
        className="sm:max-w-md"
      >
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-chrome-danger" />
            {t("Discard unsaved changes?")}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t("Your changes couldn't be saved and are still only on this device. Discarding will permanently delete them and reload the last version saved on the server. This can't be undone.")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel variant="outline">
            {t("Keep trying")}
          </AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={onConfirm}>
            {t("Discard & reload")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
