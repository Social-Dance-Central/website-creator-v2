/**
 * @file use-github-repo-status.ts
 * @description Debounced GitHub repo-existence check (green checkmark / red X in
 * AdvancedPanel's GitHub group), mirroring v1.
 */
import { useEffect, useState } from "react";
import { queryClient } from "@/lib/query-client";
import { editorQueryKey } from "@/lib/editor/server-state";
import { getSupabaseClient } from "@/lib/supabase/client";

export type GithubRepoStatus = "idle" | "checking" | "exists" | "missing" | "unavailable";

/**
 * Debounced GitHub repo-existence check for the given repo name.
 *
 * `pageId` is required: the `/check-repo` endpoint is page-scoped
 * (authorizeOwnership), so the current page's id is sent to prove the caller may
 * edit it.
 */
export function useGithubRepoStatus(repoName: string, pageId: string): GithubRepoStatus {
  const [repoStatus, setRepoStatus] = useState<GithubRepoStatus>("idle");

  useEffect(() => {
    const name = repoName.trim();
    if (!name) {
      setRepoStatus("idle");
      return;
    }
    setRepoStatus("checking");
    let cancelled = false;
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const { data } = await getSupabaseClient().auth.getSession();
          const token = data.session?.access_token;
          const body = await queryClient.fetchQuery({
            queryKey: editorQueryKey("repo", name), staleTime: 60_000,
            queryFn: async ({ signal }) => {
              const res = await fetch("/api/v1/check-repo", {
                method: "POST",
                headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
                body: JSON.stringify({ repoName: name, pageId }),
                signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
              });
              if (!res.ok) throw new Error("Repository check unavailable");
              return res.json() as Promise<{ exists: boolean }>;
            },
          });
          if (!cancelled) setRepoStatus(body.exists ? "exists" : "missing");
        } catch {
          if (!cancelled) setRepoStatus("unavailable");
        }
      })();
    }, 500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [repoName, pageId]);

  return repoStatus;
}
