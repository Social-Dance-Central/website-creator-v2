import { useState } from "react";
import { supabase } from "@/lib/supabase/externalClient";
import { exportToGitHub } from "@/lib/githubExporter";
import { toast } from "sonner";
import { Page } from "@/types/page";
import { getErrorMessage } from "@/lib/errorUtils";
import { buildPageUpdatePayload } from "@/lib/pageFields";

interface UseGitHubPublishProps {
  page: Page | null;
  setPage: (newPage: Page | ((prev: Page | null) => Page)) => void;
  setIsSaving: React.Dispatch<React.SetStateAction<boolean>>;
}

export function useGitHubPublish({
  page,
  setPage,
  setIsSaving,
}: UseGitHubPublishProps) {
  const [isPublishingToGitHub, setIsPublishingToGitHub] = useState(false);

  const publishChanges = async () => {
    if (!page) return;
    
    setIsSaving(true);
    try {
      // Build payload from allowlisted fields only (SAFE approach)
      const updatePayload = {
        ...buildPageUpdatePayload(page as unknown as Record<string, unknown>),
        status: "published" as const,
      };

      const { error } = await supabase
        .from("pages")
        .update(updatePayload)
        .eq("id", page.id);

      if (error) throw error;
      
      setPage({ ...page, status: "published" });
      toast.success("Changes saved to database!");

      // Then, publish to GitHub if configured
      if (page.github_repo_name?.trim()) {
        setIsPublishingToGitHub(true);
        
        const result = await exportToGitHub({
          pageId: page.id,
          repoName: page.github_repo_name.trim(),
          commitMessage: `Update website - ${new Date().toLocaleString()}`,
        });

        setIsPublishingToGitHub(false);

        if (result.success) {
          toast.success(
            <div className="flex flex-col gap-1">
              <span className="font-medium">Published!</span>
              <span className="text-xs text-muted-foreground">
                Changes will be live in 1-2 minutes.
              </span>
            </div>,
            { duration: 6000 }
          );
        } else {
          const rawError = result.error || "Unknown error";
          let guidance = "";
          if (rawError.includes("Too many files") || rawError.includes("tree entries")) {
            guidance = " Try removing some images or splitting content across pages.";
          } else if (rawError.includes("timed out")) {
            guidance = " Your site may be too large. Try reducing the number of images.";
          } else if (rawError.includes("not configured") || rawError.includes("token") || rawError.includes("auth")) {
            guidance = " Please check your GitHub repository settings.";
          } else if (rawError.includes("Server Error") || rawError.includes("502") || rawError.includes("503")) {
            guidance = " GitHub may be experiencing issues. Please try again in a few minutes.";
          }
          toast.error("GitHub publish failed: " + rawError + guidance, { duration: 10000 });
        }
      }
    } catch (error: unknown) {
      toast.error("Failed to publish: " + getErrorMessage(error));
    } finally {
      setIsSaving(false);
      setIsPublishingToGitHub(false);
    }
  };

  return {
    isPublishingToGitHub,
    publishChanges,
  };
}
