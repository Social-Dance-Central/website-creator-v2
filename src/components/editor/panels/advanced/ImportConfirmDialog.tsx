/**
 * @file ImportConfirmDialog.tsx
 * @description The destructive full-page-import confirmation dialog. A real
 * component (not a PanelGroup factory) — it is rendered as a SIBLING of
 * <PanelList> in AdvancedPanel, exactly as before, so it stays mounted
 * independent of whether the "Import" group is expanded or collapsed
 * (PanelGroup unmounts its children entirely while closed).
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
import type { useFullPageTransfer } from "./use-full-page-transfer";

export function ImportConfirmDialog({
  pending,
  setPending,
  applyImport,
}: Pick<ReturnType<typeof useFullPageTransfer>, "pending" | "setPending" | "applyImport">) {
  const { t } = useTranslation("editor");
  return (
    <AlertDialog
      open={pending !== null}
      onOpenChange={(open) => { if (!open) setPending(null); }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("Overwrite this page with the imported file?")}</AlertDialogTitle>
          <AlertDialogDescription>
            {pending
              ? pending.result.blogPosts.length > 0
                ? t(
                    "\"{{fileName}}\" will overwrite this page's settings, hero, theme and typography, and replace all {{sectionCount}} section(s). The page URL slug is kept. {{blogCount}} blog post(s) will be imported and saved immediately (same-slug posts overwritten). You can undo section changes with Ctrl+Z; page settings/sections aren't saved until you click Save.",
                    {
                      fileName: pending.fileName,
                      sectionCount: pending.result.sectionCount,
                      blogCount: pending.result.blogPosts.length,
                    },
                  )
                : t(
                    "\"{{fileName}}\" will overwrite this page's settings, hero, theme and typography, and replace all {{sectionCount}} section(s). The page URL slug is kept. You can undo section changes with Ctrl+Z; page settings/sections aren't saved until you click Save.",
                    {
                      fileName: pending.fileName,
                      sectionCount: pending.result.sectionCount,
                    },
                  )
              : ""}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("Cancel")}</AlertDialogCancel>
          <AlertDialogAction onClick={applyImport}>{t("Import & overwrite")}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
