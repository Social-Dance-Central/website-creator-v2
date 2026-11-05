/**
 * @file clone-page-group.tsx
 * @description Builds AdvancedPanel's "Clone page" PanelGroup (admin-only): a
 * single action that duplicates the whole page into a new page owned by the
 * calling admin, behind a confirming AlertDialog. Returned as a plain
 * `<PanelGroup>` element for the same reason as `ownership-group.tsx`.
 */
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Copy, Loader2 } from "lucide-react";
import { PanelGroup } from "@/components/editor/shared/PanelGroup";
import { i18nextEditor } from "@/i18n/i18n";
import type { useClonePage } from "./use-clone-page";

export function buildClonePageGroup({
  cloning,
  cloneDialogOpen,
  setCloneDialogOpen,
  handleClonePage,
}: ReturnType<typeof useClonePage>) {
  return (
    <PanelGroup id="clone-page-group" key="clone-page" title={i18nextEditor.t("Clone page")} summary={i18nextEditor.t("Duplicate into a new site")} icon={Copy}>
      <p className="text-sm text-chrome-ink-3">
        {i18nextEditor.t(
          "Create a full copy of this page as a new site you own. The original is left untouched; the copy gets a fresh URL slug and no linked repository.",
        )}
      </p>
      <AlertDialog open={cloneDialogOpen} onOpenChange={setCloneDialogOpen}>
        <AlertDialogTrigger render={
          <Button variant="secondary" size="sm" className="w-full" disabled={cloning}>
            {cloning && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            {i18nextEditor.t("Clone this page")}
          </Button>
        } />
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{i18nextEditor.t("Clone this page?")}</AlertDialogTitle>
            <AlertDialogDescription>
              {i18nextEditor.t(
                "This creates a new site owned by you with a copy of every section and setting. The original page is not changed. You'll be taken to the copy.",
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{i18nextEditor.t("Cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={handleClonePage}>{i18nextEditor.t("Clone page")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </PanelGroup>
  );
}
