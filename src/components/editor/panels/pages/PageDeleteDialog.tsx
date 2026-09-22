/**
 * @file PageDeleteDialog.tsx
 * @description Controlled delete-confirmation dialog for a page node, shared by
 * the list-row kebab and the detail view so both delete paths behave identically.
 * `onDelete` receives the value passed to `deletePageNode`'s second arg: `true`
 * also removes the page's assigned sections, `false` reparents them to Main. Both
 * are undoable with Ctrl+Z. Base UI's AlertDialog portals to <body>, so this stays
 * independent of the kebab Popover's lifecycle (no fragile trigger-nested-in-popover).
 */
import { useTranslation } from "react-i18next";
import { pluralize } from "@/lib/editor/format";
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

export function PageDeleteDialog({
  open,
  onOpenChange,
  label,
  attachedCount,
  onDelete,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  label: string;
  attachedCount: number;
  onDelete: (deleteSections: boolean) => void;
}) {
  const { t } = useTranslation("editor");
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("Delete “{{label}}”?", { label })}</AlertDialogTitle>
          <AlertDialogDescription>
            {attachedCount > 0
              // TODO(i18n): plural — pluralize() returns an untranslated English count phrase.
              ? t("This page has {{count}}. Choose what to do with them. You can undo with Ctrl+Z.", { count: pluralize(attachedCount, "assigned section") })
              : t("The page will be removed. You can undo with Ctrl+Z.")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {/* Full-width stacked actions: the labels are long, so a row would
            overflow the narrow dialog card. */}
        <AlertDialogFooter className="flex-col sm:flex-col sm:justify-stretch sm:gap-2">
          {attachedCount > 0 && (
            <AlertDialogAction
              className="w-full"
              onClick={() => { onDelete(false); }}
            >
              {t("Move sections to Main")}
            </AlertDialogAction>
          )}
          <AlertDialogAction
            onClick={() => { onDelete(true); }}
            className="w-full bg-destructive text-destructive-foreground hover:bg-destructive/90"
          >
            {attachedCount > 0 ? t("Delete page + sections") : t("Delete page")}
          </AlertDialogAction>
          <AlertDialogCancel className="w-full">{t("Cancel")}</AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
