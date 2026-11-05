/**
 * @file ownership-group.tsx
 * @description Builds AdvancedPanel's "Ownership" PanelGroup (current owner +
 * transfer-to-email flow with a confirming AlertDialog nested inside — matching
 * the original layout). Returned as a plain `<PanelGroup>` element for the same
 * reason as `import-group.tsx` (see its header comment).
 */
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { FieldRow, fieldLabelClass } from "@/components/editor/shared/FieldRow";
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
import { Loader2, UserCog } from "lucide-react";
import { PanelGroup } from "@/components/editor/shared/PanelGroup";
import { i18nextEditor } from "@/i18n/i18n";
import type { useOwnershipTransfer } from "./use-ownership-transfer";

export function buildOwnershipGroup({
  ownerEmail,
  ownerLoading,
  newOwnerEmail,
  setNewOwnerEmail,
  transferring,
  transferDialogOpen,
  setTransferDialogOpen,
  handleTransferOwnership,
}: ReturnType<typeof useOwnershipTransfer>) {
  const newOwnerEmailTrimmed = newOwnerEmail.trim();
  return (
    <PanelGroup id="ownership-group" key="ownership" title={i18nextEditor.t("Ownership")} summary={i18nextEditor.t("Transfer to another account")} icon={UserCog}>
      <div className="flex flex-col gap-[var(--chrome-label-gap)]">
        <Label className={fieldLabelClass}>{i18nextEditor.t("Current owner")}</Label>
        <p className="text-sm text-chrome-ink-3">
          {ownerLoading ? (
            <span className="flex items-center gap-1.5">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              {i18nextEditor.t("Loading…")}
            </span>
          ) : (
            ownerEmail ?? i18nextEditor.t("Unknown")
          )}
        </p>
      </div>
      <FieldRow
        label={i18nextEditor.t("Transfer to (email)")}
        htmlFor="transfer-owner-email"
        help={i18nextEditor.t("The email must belong to a registered user. The current owner loses access once the page is transferred.")}
      >
        <Input
          id="transfer-owner-email"
          type="email"
          value={newOwnerEmail}
          onChange={(e) => { setNewOwnerEmail(e.target.value); }}
          placeholder={i18nextEditor.t("new-owner@example.com")}
          autoComplete="off"
        />
      </FieldRow>
      <AlertDialog open={transferDialogOpen} onOpenChange={setTransferDialogOpen}>
        <AlertDialogTrigger render={
          <Button
            variant="destructive"
            size="sm"
            className="w-full"
            disabled={newOwnerEmail.trim() === "" || transferring}
          >
            {transferring && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            {i18nextEditor.t("Transfer ownership")}
          </Button>
        } />
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {i18nextEditor.t("Transfer this page to {{email}}?", { email: newOwnerEmailTrimmed })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {ownerEmail
                ? i18nextEditor.t(
                    "{{ownerEmail}} will lose access to this page. If {{newOwnerEmail}} is a registered user, they become the new owner. This takes effect immediately.",
                    { ownerEmail, newOwnerEmail: newOwnerEmailTrimmed },
                  )
                : i18nextEditor.t(
                    "If {{newOwnerEmail}} is a registered user, they become the new owner. This takes effect immediately.",
                    { newOwnerEmail: newOwnerEmailTrimmed },
                  )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{i18nextEditor.t("Cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={handleTransferOwnership}>
              {i18nextEditor.t("Transfer")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </PanelGroup>
  );
}
