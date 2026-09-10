import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useExport } from "@/hooks/editor/use-export";
import type { EditorStoreApi } from "@/store/editor-store";

/** Save the current document before exporting, and surface the export outcome. */
export function useEditorPublish(store: EditorStoreApi, savePage: () => Promise<boolean>) {
  const { startExport, isExporting, status, result, isMonitoringPaused, error: exportError, checkAgain } = useExport();
  const [isSavingForPublish, setIsSavingForPublish] = useState(false);
  const publishingRef = useRef(false);

  const handlePublish = useCallback(async () => {
    const page = store.getState().page;
    if (!page?.id || publishingRef.current || isExporting) return;
    publishingRef.current = true;
    setIsSavingForPublish(true);
    try {
      // The worker reads persisted content. A save superseded by newer edits
      // returns false, so publishing cannot silently omit those edits.
      if (!await savePage() || store.getState().page !== page) {
        toast.error("Publish failed", {
          description: "Couldn't save your latest changes. Please try again.",
        });
        return;
      }
      await startExport(page.id, page.github_repo_name?.trim() || undefined);
    } catch {
      toast.error("Publish failed", {
        description: "Something went wrong while publishing. Please try again.",
      });
    } finally {
      publishingRef.current = false;
      setIsSavingForPublish(false);
    }
  }, [store, savePage, startExport, isExporting]);

  useEffect(() => {
    if (status === "done") {
      const downloadUrl = result?.downloadUrl;
      toast.success("Published successfully", {
        className: "chrome-publish-toast",
        description: "May take up to 2 min to go live.",
        ...(downloadUrl ? {
          action: {
            label: "Download .zip",
            onClick: () => { window.open(downloadUrl, "_blank", "noopener,noreferrer"); },
          },
        } : {}),
      });
    } else if (status === "failed") {
      toast.error("Publish failed", {
        description: "Something went wrong while publishing. Please try again.",
      });
    }
  }, [status, result]);

  return { handlePublish, isPublishing: isSavingForPublish || isExporting, isMonitoringPaused, exportError, checkAgain };
}
