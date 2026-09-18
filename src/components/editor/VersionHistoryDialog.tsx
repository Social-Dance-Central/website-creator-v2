/**
 * @file VersionHistoryDialog.tsx
 * @description Phase 3 (B1) version-history / restore surface. Lists a page's
 * recent published versions (timestamp + version) and lets ANY page editor
 * restore one. Restoring replaces the current draft for everyone, so — reusing
 * the same presence-gated AlertDialog pattern as Save/Rollback (EditorLayout) —
 * it confirms first when other collaborators are present. On success the store's
 * Phase 0 re-session reconnects every client to the restored draft.
 *
 * The data-fetching + restore logic lives in the inner {@link VersionHistoryContent},
 * rendered only inside `<DialogContent>` (Radix unmounts it while closed) — so the
 * react-query hooks never run until the dialog is opened.
 */
import { useState } from "react";
import { History, Loader2, RotateCcw } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useSnapshots, useInvalidateSnapshots } from "@/hooks/editor/use-snapshots";

interface VersionHistoryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pageId: string | undefined;
  /** Other collaborators currently present (drives the confirm gate). */
  presenceCount: number;
  /** Restore the page to a snapshot; resolves true on success. */
  onRestore: (snapshotId: string) => Promise<boolean>;
  /** A restore POST is in flight. */
  isRestoring: boolean;
}

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

interface VersionHistoryContentProps {
  pageId: string | undefined;
  presenceCount: number;
  onRestore: (snapshotId: string) => Promise<boolean>;
  isRestoring: boolean;
  onClose: () => void;
}

/** The list + restore body. Mounted only while the dialog is open. */
function VersionHistoryContent({
  pageId,
  presenceCount,
  onRestore,
  isRestoring,
  onClose,
}: VersionHistoryContentProps) {
  const { snapshots, isLoading, error, refetch } = useSnapshots(pageId, true);
  const invalidateSnapshots = useInvalidateSnapshots();
  // The snapshot pending a presence-gated confirm; null = no confirm open.
  const [pendingRestoreId, setPendingRestoreId] = useState<string | null>(null);

  const doRestore = async (snapshotId: string) => {
    const ok = await onRestore(snapshotId);
    if (ok) {
      // A restore also creates an auto-snapshot of the pre-restore draft — refresh.
      invalidateSnapshots(pageId);
      refetch();
      onClose();
    }
  };

  const requestRestore = (snapshotId: string) => {
    if (presenceCount > 0) {
      setPendingRestoreId(snapshotId);
      return;
    }
    void doRestore(snapshotId);
  };

  const confirmRestore = () => {
    const id = pendingRestoreId;
    setPendingRestoreId(null);
    if (id) void doRestore(id);
  };

  return (
    <>
      {isLoading ? (
        <div className="flex items-center justify-center gap-2 py-8 text-sm text-chrome-ink-3">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading versions…
        </div>
      ) : error ? (
        <div className="flex flex-col items-center gap-3 py-8 text-sm text-chrome-danger">
          <span>Couldn&apos;t load version history.</span>
          <Button variant="outline" size="sm" onClick={refetch}>Try again</Button>
        </div>
      ) : snapshots.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-8 text-sm text-chrome-ink-3">
          <History className="h-6 w-6 text-chrome-ink-4" />
          <span>No published versions yet. Publish your page to create one.</span>
        </div>
      ) : (
        <ScrollArea className="max-h-80">
          <ul className="flex flex-col gap-1 pr-3">
            {snapshots.map((snapshot) => (
              <li
                key={snapshot.id}
                className="flex items-center justify-between gap-3 rounded-md border border-chrome-line px-3 py-2"
              >
                <div className="min-w-0">
                  <div className="text-sm text-chrome-ink truncate">
                    {formatTimestamp(snapshot.publishedAt)}
                  </div>
                  {snapshot.version != null && (
                    <div className="text-xs text-chrome-ink-3">
                      Version {snapshot.version}
                    </div>
                  )}
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => { requestRestore(snapshot.id); }}
                  disabled={isRestoring}
                  className="shrink-0"
                >
                  {isRestoring ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <RotateCcw className="h-4 w-4" />
                  )}
                  <span className="ml-1 sm:ml-2">Restore</span>
                </Button>
              </li>
            ))}
          </ul>
        </ScrollArea>
      )}

      {/* Presence-gated confirm — shown only when other collaborators are present.
          Mirrors the Save/Rollback confirm pattern in EditorLayout. */}
      <AlertDialog
        open={pendingRestoreId !== null}
        onOpenChange={(o) => { if (!o) setPendingRestoreId(null); }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Restore this version?</AlertDialogTitle>
            <AlertDialogDescription>
              {`${String(presenceCount)} other ${presenceCount === 1 ? "collaborator is" : "collaborators are"} editing this page. Restoring replaces the shared page with the selected published version for everyone, dropping all unsaved changes. The current draft is saved to history first, so you can restore back to it.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmRestore}>Restore</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export function VersionHistoryDialog({
  open,
  onOpenChange,
  pageId,
  presenceCount,
  onRestore,
  isRestoring,
}: VersionHistoryDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Version history</DialogTitle>
          <DialogDescription>
            Restore your page to a previously published version. Restoring replaces
            the current draft for everyone editing this page.
          </DialogDescription>
        </DialogHeader>
        <VersionHistoryContent
          pageId={pageId}
          presenceCount={presenceCount}
          onRestore={onRestore}
          isRestoring={isRestoring}
          onClose={() => { onOpenChange(false); }}
        />
      </DialogContent>
    </Dialog>
  );
}
