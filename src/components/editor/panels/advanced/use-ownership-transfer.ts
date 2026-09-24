/**
 * @file use-ownership-transfer.ts
 * @description Ownership transfer (admin-only panel). Resolves the current owner's
 * email via the admin RPC (the browser cannot read auth.users itself), then allows
 * handing the page to another registered user.
 */
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";
import { getPageOwnerEmail, transferPageOwnership } from "@/lib/supabase/queries";
import type { Page } from "@/types";

export function useOwnershipTransfer(pageId: string, updatePage: (updates: Partial<Page>) => void) {
  const { t } = useTranslation("editor");
  const [ownerEmail, setOwnerEmail] = useState<string | null>(null);
  const [ownerLoading, setOwnerLoading] = useState(true);
  const [newOwnerEmail, setNewOwnerEmail] = useState("");
  const [transferring, setTransferring] = useState(false);
  const [transferDialogOpen, setTransferDialogOpen] = useState(false);

  useEffect(() => {
    // Skip while `pageId` is transiently undefined during a collab page-switch;
    // the effect re-runs once the real id arrives. `getPageOwnerEmail` also
    // backstops a falsy id by returning null.
    if (!pageId) return;
    let cancelled = false;
    setOwnerLoading(true);
    void getPageOwnerEmail(pageId)
      .then((email) => {
        if (!cancelled) setOwnerEmail(email);
      })
      .finally(() => {
        if (!cancelled) setOwnerLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [pageId]);

  const handleTransferOwnership = (): void => {
    const email = newOwnerEmail.trim();
    if (!email || transferring) return;
    setTransferring(true);
    void transferPageOwnership(pageId, email)
      .then((result) => {
        switch (result.status) {
          case "ok":
            toast.success(t("Ownership transferred to {{email}}.", { email: result.email ?? email }));
            setOwnerEmail(result.email ?? email);
            if (result.user_id) updatePage({ owner_id: result.user_id });
            setNewOwnerEmail("");
            break;
          case "user_not_found":
            toast.error(t("No registered user with that email."));
            break;
          case "already_owner":
            toast.info(t("That user already owns this page."));
            break;
          case "slug_conflict":
            toast.error(t("That user already has a page with this URL slug. Change the slug first."));
            break;
          default:
            toast.error(t("Couldn't transfer ownership. Please try again."));
        }
      })
      .catch((err: unknown) => {
        toast.error(err instanceof Error ? err.message : t("Couldn't transfer ownership."));
      })
      .finally(() => {
        setTransferring(false);
      });
  };

  return {
    ownerEmail,
    ownerLoading,
    newOwnerEmail,
    setNewOwnerEmail,
    transferring,
    transferDialogOpen,
    setTransferDialogOpen,
    handleTransferOwnership,
  };
}
