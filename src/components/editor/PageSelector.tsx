/**
 * @file PageSelector.tsx
 * @description Toolbar dropdown for switching between the owner's pages and
 * creating new ones. Guards against losing unsaved changes when switching.
 */

import { useState } from "react";
import { useTranslation } from "react-i18next";
import { RoleBadge } from "@/components/editor/shared/RoleBadge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
import { Check, ChevronsUpDown, Plus } from "lucide-react";
import type { PageSummary } from "@/lib/supabase/queries";

interface PageSelectorProps {
  pages: PageSummary[];
  currentPageId: string | undefined;
  currentTitle: string;
  onSelectPage: (id: string) => void;
  onCreatePage: () => void;
  hasUnsavedChanges: boolean;
  /** Whether the current user may create new pages (admins only). */
  canCreatePage: boolean;
}

/** Pending navigation awaiting unsaved-changes confirmation. */
type PendingAction = { type: "select"; id: string } | { type: "create" };

export function PageSelector({
  pages,
  currentPageId,
  currentTitle,
  onSelectPage,
  onCreatePage,
  hasUnsavedChanges,
  canCreatePage,
}: PageSelectorProps) {
  const { t } = useTranslation("editor");
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);

  const runAction = (action: PendingAction) => {
    if (action.type === "create") {
      onCreatePage();
    } else {
      onSelectPage(action.id);
    }
  };

  const handleSelect = (id: string) => {
    if (id === currentPageId) return;
    if (hasUnsavedChanges) {
      setPendingAction({ type: "select", id });
    } else {
      onSelectPage(id);
    }
  };

  const handleCreate = () => {
    if (hasUnsavedChanges) {
      setPendingAction({ type: "create" });
    } else {
      onCreatePage();
    }
  };

  const handleConfirm = () => {
    if (pendingAction) runAction(pendingAction);
    setPendingAction(null);
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="sm"
              className="h-auto min-w-0 max-w-[12rem] sm:max-w-[20rem] lg:max-w-[28rem] xl:max-w-[40rem] px-1.5 py-0.5 -ml-1.5"
              title={currentTitle || t("Untitled")}
            >
              <span className="font-heading font-semibold truncate text-sm sm:text-base leading-tight">
                {currentTitle || t("Untitled")}
              </span>
              <ChevronsUpDown className="ml-1 h-3.5 w-3.5 shrink-0 text-chrome-ink-3" />
            </Button>
          }
        />
        <DropdownMenuContent align="start" className="min-w-56 max-w-[min(90vw,32rem)] w-auto">
          {pages.map((page) => (
            <DropdownMenuItem
              key={page.id}
              onClick={() => { handleSelect(page.id); }}
              className="gap-2"
            >
              <Check
                className={
                  page.id === currentPageId
                    ? "h-4 w-4 shrink-0 opacity-100"
                    : "h-4 w-4 shrink-0 opacity-0"
                }
              />
              <span className="whitespace-nowrap">{page.title || page.slug || t("Untitled")}</span>
              <RoleBadge role={page.userRole} className="ml-auto" />
            </DropdownMenuItem>
          ))}
          {pages.length > 0 && canCreatePage && <DropdownMenuSeparator />}
          {canCreatePage && (
            <DropdownMenuItem onClick={handleCreate} className="gap-2">
              <Plus className="h-4 w-4 shrink-0" />
              <span>{t("New Page")}</span>
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <AlertDialog
        open={pendingAction !== null}
        onOpenChange={(open) => { if (!open) setPendingAction(null); }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("You have unsaved changes")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("Switch pages anyway? Your changes will be lost unless you save.")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("Cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirm}>
              {t("Discard & switch")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
