/**
 * @file use-clone-page.ts
 * @description Clone-page action (admin-only panel). Duplicates the whole page
 * document into a new page owned by the calling admin via the admin `clone_page`
 * RPC, then navigates to the new page. A full-page navigation is used so the
 * editor store + page list load fresh for the brand-new page.
 */
import { useState } from "react";
import { toast } from "sonner";
import { clonePage } from "@/lib/supabase/queries";
import { i18nextEditor } from "@/i18n/i18n";

export function useClonePage(pageId: string) {
  const [cloning, setCloning] = useState(false);
  const [cloneDialogOpen, setCloneDialogOpen] = useState(false);

  const handleClonePage = (): void => {
    if (cloning) return;
    setCloning(true);
    void clonePage(pageId)
      .then((newId) => {
        toast.success(i18nextEditor.t("Page cloned. Opening the copy…"));
        // Full-page navigation so the new page loads with a fresh editor store
        // and an up-to-date page list (the sidebar switcher re-fetches on load).
        window.location.assign(`/edit/${newId}`);
      })
      .catch((err: unknown) => {
        toast.error(err instanceof Error ? err.message : i18nextEditor.t("Couldn't clone the page."));
        setCloning(false);
      });
  };

  return {
    cloning,
    cloneDialogOpen,
    setCloneDialogOpen,
    handleClonePage,
  };
}
