/**
 * @file TypeChangeDialog.tsx
 * @description The destructive type-change confirmation dialog. A real
 * component (not a PanelGroup factory) — it is rendered as a SIBLING of
 * <PanelList> in DetailView, exactly as before, so it stays mounted independent
 * of which group is expanded or collapsed (PanelGroup unmounts its children
 * entirely while closed).
 */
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
import { getSectionTypeLabel } from "@/components/editor/panels/sectionTypeIcon";
import type { SectionType } from "@/types";

export function TypeChangeDialog({
  pendingType,
  setPendingType,
  onConfirm,
}: {
  pendingType: SectionType | null;
  setPendingType: (v: SectionType | null) => void;
  onConfirm: () => void;
}) {
  const { t } = useTranslation("editor");
  return (
    <AlertDialog open={pendingType !== null} onOpenChange={(o) => { if (!o) setPendingType(null); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("Change section type?")}</AlertDialogTitle>
          <AlertDialogDescription>
            {t(
              "Switching to “{{type}}” will clear this section’s current content. Its title, position, colors, and background are kept. You can undo with Ctrl+Z.",
              { type: pendingType ? getSectionTypeLabel(pendingType) : "" },
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("Cancel")}</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm}>
            {t("Change type")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
