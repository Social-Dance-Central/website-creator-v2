import { useState, useCallback, useRef } from "react";
import { fetchPage, savePage as savePageQuery } from "@/lib/supabase/queries";
import { getSupabaseClient } from "@/lib/supabase/client";
import { logger } from "@/lib/logger";
import { useAuthStore } from "@/store";
import type { EditorStoreApi } from "@/store/editor-store";

export interface UsePageCrudResult {
  isLoading: boolean;
  isSaving: boolean;
  error: string | null;
  loadPage: () => Promise<void>;
  loadPageById: (pageId: string) => Promise<void>;
  savePage: () => Promise<boolean>;
}

export function usePageCrud(store: EditorStoreApi): UsePageCrudResult {
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isLoadingRef = useRef(false);

  const loadPage = useCallback(async () => {
    if (isLoadingRef.current) return;
    isLoadingRef.current = true;
    setIsLoading(true);
    setError(null);

    try {
      const supabase = getSupabaseClient();

      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Not authenticated");

      const { data: rows, error: rowsError } = await supabase
        .from("pages_v2")
        .select("id, owner_id, updated_at")
        .eq("owner_id", user.id)
        .order("updated_at", { ascending: false })
        .limit(10);

      if (!rowsError && rows[0]) {
        const page = await fetchPage(String(rows[0].id));
        if (page) {
          store.getState().setPage(page);
        } else {
          setError("Failed to load page data. Please try refreshing.");
        }
        return;
      }

      // No owned pages. Only admins may create pages, so non-admins (e.g.
      // invited collaborators landing on the bare /edit route) get a friendly
      // empty state instead of a failed auto-create against the RLS gate.
      if (!useAuthStore.getState().isAdmin) {
        setError(
          "You don't have any pages yet. Ask an administrator to create one or invite you to edit a page.",
        );
        return;
      }

      // Admins administer existing pages rather than owning their own. With no
      // owned page, drop them into a random existing page (RLS lets admins read
      // every page). Capped at 100 rows — picking among them is plenty to land
      // the admin on real content; if the system has no pages at all, show a
      // friendly empty state instead of auto-creating one.
      const { data: anyRows, error: anyError } = await supabase
        .from("pages_v2")
        .select("id")
        .limit(100);

      if (anyError || anyRows.length === 0) {
        setError("There are no pages yet. Create your first page to get started.");
        return;
      }

      const randomRow = anyRows[Math.floor(Math.random() * anyRows.length)];
      if (!randomRow) {
        setError("Failed to load page data. Please try refreshing.");
        return;
      }

      const page = await fetchPage(String(randomRow.id));
      if (page) {
        store.getState().setPage(page);
      } else {
        setError("Failed to load page data. Please try refreshing.");
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : typeof err === "object" && err !== null && "message" in err ? String((err as { message: unknown }).message) : String(err);
      logger.error("Failed to load page", { error: message });
      setError("Failed to load page. Please try refreshing.");
    } finally {
      setIsLoading(false);
      isLoadingRef.current = false;
    }
  }, [store]);

  const loadPageById = useCallback(async (pageId: string) => {
    if (isLoadingRef.current) return;
    isLoadingRef.current = true;
    setIsLoading(true);
    setError(null);
    try {
      const page = await fetchPage(pageId);
      if (page) {
        store.getState().setPage(page);
      } else {
        setError("Failed to load page data. Please try refreshing.");
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unknown error";
      logger.error("Failed to load page by id", { pageId, error: message });
      setError("Failed to load page. Please try refreshing.");
    } finally {
      setIsLoading(false);
      isLoadingRef.current = false;
    }
  }, [store]);

  const savePage = useCallback(async (): Promise<boolean> => {
    const { page, markSaving, markSaved, markError } = store.getState();
    if (!page) return false;

    setIsSaving(true);
    markSaving();

    try {
      const success = await savePageQuery(page);
      if (success) {
        markSaved();
        return true;
      }
      markError();
      return false;
    } catch {
      markError();
      return false;
    } finally {
      setIsSaving(false);
    }
  }, [store]);

  return { isLoading, isSaving, error, loadPage, loadPageById, savePage };
}
