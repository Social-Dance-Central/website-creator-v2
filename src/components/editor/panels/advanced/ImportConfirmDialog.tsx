/**
 * @file ImportConfirmDialog.tsx
 * @description The destructive full-page-import confirmation dialog. A real
 * component (not a PanelGroup factory) — it is rendered as a SIBLING of
 * <PanelList> in AdvancedPanel, exactly as before, so it stays mounted
 * independent of whether the "Import" group is expanded or collapsed
 * (PanelGroup unmounts its children entirely while closed).
 */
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
  return (
    <AlertDialog
      open={pending !== null}
      onOpenChange={(open) => { if (!open) setPending(null); }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Overwrite this page with the imported file?</AlertDialogTitle>
          <AlertDialogDescription>
            {pending
              ? `"${pending.fileName}" will overwrite this page's settings, hero, theme and typography, and replace all ${String(pending.result.sectionCount)} section(s). The page URL slug is kept.${
                  pending.result.blogPosts.length > 0
                    ? ` ${String(pending.result.blogPosts.length)} blog post(s) will be imported and saved immediately (same-slug posts overwritten).`
                    : ""
                } You can undo section changes with Ctrl+Z; page settings/sections aren't saved until you click Save.`
              : ""}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={applyImport}>Import &amp; overwrite</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
