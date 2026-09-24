/**
 * @file BackupRecoveryDialog.tsx
 * @description Dialog shown when a local backup is found that's newer than the saved DB version.
 */

import { useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { pluralize } from "@/lib/editor/format";
import { formatDistanceToNow } from "date-fns";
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
import { RotateCcw, Trash2, Clock } from "lucide-react";
import type { BackupEntry } from "@/lib/backup";
import type { Section } from "@/types";

interface BackupRecoveryDialogProps {
  open: boolean;
  backup: BackupEntry | null;
  currentSections?: Section[];
  onRestore: () => void;
  onDiscard: () => void;
}

function countChangedSections(
  backupSections: Section[],
  currentSections: Section[],
): number {
  const currentMap = new Map(
    currentSections.map((s) => [s.id, JSON.stringify(s)]),
  );
  let changed = 0;
  for (const section of backupSections) {
    const current = currentMap.get(section.id);
    if (current === undefined || current !== JSON.stringify(section)) {
      changed++;
    }
  }
  for (const section of currentSections) {
    if (!backupSections.some((s) => s.id === section.id)) {
      changed++;
    }
  }
  return changed;
}

export function BackupRecoveryDialog({
  open,
  backup,
  currentSections,
  onRestore,
  onDiscard,
}: BackupRecoveryDialogProps) {
  const { t } = useTranslation("editor");
  const changedCount = useMemo(() => {
    if (!backup) return 0;
    if (!currentSections) return backup.sectionCount;
    return countChangedSections(backup.page.sections ?? [], currentSections);
  }, [backup, currentSections]);

  // Focus the dialog container (not a button) on open so neither action button
  // shows a focus ring. The popup div has tabIndex -1, so it accepts focus
  // without a visible highlight while keeping the focus trap intact.
  const popupRef = useRef<HTMLDivElement>(null);

  if (!backup) return null;

  const timeAgo = formatDistanceToNow(new Date(backup.timestamp), {
    addSuffix: true,
  });

  return (
    <AlertDialog open={open}>
      <AlertDialogContent
        ref={popupRef}
        initialFocus={popupRef}
        className="sm:max-w-md"
      >
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2">
            <RotateCcw className="h-5 w-5 text-chrome-accent" />
            {t("Unsaved Work Found")}
          </AlertDialogTitle>
          <AlertDialogDescription render={<div className="space-y-3" />}>
              <p>
                {t("A local backup was found that may contain unsaved work from a previous session.")}
              </p>
              <div className="flex items-center gap-4 p-3 bg-muted rounded-lg text-sm">
                <div className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-muted-foreground" />
                  <span className="font-medium">{timeAgo}</span>
                </div>
                <div className="text-muted-foreground">
                  {/* TODO(i18n): plural — pluralize() output ("N section(s)") not yet localized */}
                  {pluralize(changedCount, "section")}
                </div>
              </div>
              <p className="text-sm">
                {t("Would you like to restore this backup or discard it and use the last saved version?")}
              </p>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="sm:justify-between">
          <AlertDialogCancel variant="outline" onClick={onDiscard} className="gap-2">
            <Trash2 className="h-4 w-4" />
            {t("Discard Backup")}
          </AlertDialogCancel>
          <AlertDialogAction onClick={onRestore} className="gap-2">
            <RotateCcw className="h-4 w-4" />
            {t("Restore Backup")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
