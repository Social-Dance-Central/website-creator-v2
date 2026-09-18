/**
 * @file use-snapshots.ts
 * @description Query the published-version history for a page (Phase 3, B1). Reads
 * `GET /api/v1/pages/:pageId/snapshots` (owner/editor scoped). Follows the auth +
 * fetch conventions of `use-export.ts`; unlike that hook it does not poll — the
 * list only changes on publish/restore, so it refetches on demand (the version-
 * history dialog enables it while open and invalidates it after a restore).
 */
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { getSupabaseClient } from "@/lib/supabase/client";
import { awaitWithSignal } from "@/lib/operation-timeout";

export interface PageSnapshotSummary {
  id: string;
  publishedAt: string;
  version: number | null;
  createdAt: string;
}

interface SnapshotListResponse {
  snapshots: PageSnapshotSummary[];
}

async function getAuthHeader(signal: AbortSignal): Promise<string> {
  const supabase = getSupabaseClient();
  const { data } = await awaitWithSignal(
    supabase.auth.getSession(),
    signal,
    "Authentication timed out. Please try again.",
  );
  const token = data.session?.access_token;
  if (!token) throw new Error("Not authenticated");
  return `Bearer ${token}`;
}

function snapshotsQueryKey(pageId: string | undefined): [string, string | undefined] {
  return ["page-snapshots", pageId];
}

export interface UseSnapshotsResult {
  snapshots: PageSnapshotSummary[];
  isLoading: boolean;
  error: string | null;
  refetch: () => void;
}

/**
 * List a page's recent published versions. `enabled` gates the fetch (the dialog
 * passes `open` so it only loads while shown).
 */
export function useSnapshots(pageId: string | undefined, enabled = true): UseSnapshotsResult {
  const { data, error, isLoading, refetch } = useQuery({
    queryKey: snapshotsQueryKey(pageId),
    queryFn: async ({ signal }): Promise<PageSnapshotSummary[]> => {
      if (!pageId) throw new Error("No page ID");
      const deadline = AbortSignal.any([signal, AbortSignal.timeout(15_000)]);
      const authHeader = await getAuthHeader(deadline);
      const res = await fetch(`/api/v1/pages/${pageId}/snapshots`, {
        headers: { Authorization: authHeader },
        signal: deadline,
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({})) as { error?: string };
        throw new Error(body.error ?? `HTTP ${String(res.status)}`);
      }
      const parsed = await res.json() as SnapshotListResponse;
      return parsed.snapshots;
    },
    enabled: enabled && pageId != null,
    staleTime: 10_000,
  });

  const doRefetch = useCallback(() => { void refetch(); }, [refetch]);

  return {
    snapshots: data ?? [],
    isLoading,
    error: error ? error.message : null,
    refetch: doRefetch,
  };
}

/** Invalidate the cached snapshot list for a page (call after a restore). */
export function invalidateSnapshots(queryClient: QueryClient, pageId: string | undefined): void {
  void queryClient.invalidateQueries({ queryKey: snapshotsQueryKey(pageId) });
}

/** Convenience hook returning an invalidator bound to the active QueryClient. */
export function useInvalidateSnapshots(): (pageId: string | undefined) => void {
  const queryClient = useQueryClient();
  return useCallback((pageId: string | undefined) => {
    invalidateSnapshots(queryClient, pageId);
  }, [queryClient]);
}
