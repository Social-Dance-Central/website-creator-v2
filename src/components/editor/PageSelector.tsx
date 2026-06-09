/**
 * @file PageSelector.tsx
 * @description Toolbar dropdown for switching between the owner's pages and
 * creating new ones. Guards against losing unsaved changes when switching.
 */

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getRoleBadge } from "./pageRole";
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
              title={currentTitle || "Untitled"}
            >
              <span className="font-heading font-semibold truncate text-sm sm:text-base leading-tight">
                {currentTitle || "Untitled"}
              </span>
              <ChevronsUpDown className="ml-1 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            </Button>
          }
        />
        <DropdownMenuContent align="start" className="min-w-56 max-w-[min(90vw,32rem)] w-auto">
          {pages.map((page) => {
            const roleBadge = getRoleBadge(page.userRole);
            return (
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
                <span className="whitespace-nowrap">{page.title || page.slug || "Untitled"}</span>
                <Badge variant={roleBadge.variant} className="ml-auto shrink-0">
                  {roleBadge.label}
                </Badge>
              </DropdownMenuItem>
            );
          })}
          {pages.length > 0 && canCreatePage && <DropdownMenuSeparator />}
          {canCreatePage && (
            <DropdownMenuItem onClick={handleCreate} className="gap-2">
              <Plus className="h-4 w-4 shrink-0" />
              <span>New Page</span>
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
            <AlertDialogTitle>You have unsaved changes</AlertDialogTitle>
            <AlertDialogDescription>
              Switch pages anyway? Your changes will be lost unless you save.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirm}>
              Discard &amp; switch
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
