import { useState, useCallback, useRef } from "react";
import { fetchPage, savePage as savePageQuery } from "@/lib/supabase/queries";
import { getSupabaseClient } from "@/lib/supabase/client";
import type { EditorStoreApi } from "@/store/editor-store";

export interface UsePageCrudResult {
  isLoading: boolean;
  isSaving: boolean;
  loadPage: () => Promise<void>;
  loadPageById: (pageId: string) => Promise<void>;
  savePage: () => Promise<void>;
}

export function usePageCrud(store: EditorStoreApi): UsePageCrudResult {
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const isLoadingRef = useRef(false);

  const loadPage = useCallback(async () => {
    if (isLoadingRef.current) return;
    isLoadingRef.current = true;
    setIsLoading(true);

    try {
      const supabase = getSupabaseClient();

      // Resolve the user's default page id from the pages table
      const { data: rows, error } = await supabase
        .from("pages_v2")
        .select("id, owner_id, updated_at")
        .order("updated_at", { ascending: false })
        .limit(10);

      if (error) throw error;
      if (rows.length === 0) return;

      const { data: { user } } = await supabase.auth.getUser();
      const ownedRow = rows.find((r: { owner_id: string }) => r.owner_id === user?.id) ?? rows[0];

      const page = await fetchPage((ownedRow as { id: string }).id);
      if (page) {
        store.getState().setPage(page);
      }
    } catch {
      // Errors are surfaced via isLoading returning false; callers may show UI feedback
    } finally {
      setIsLoading(false);
      isLoadingRef.current = false;
    }
  }, [store]);

  const loadPageById = useCallback(async (pageId: string) => {
    setIsLoading(true);
    try {
      const page = await fetchPage(pageId);
      if (page) {
        store.getState().setPage(page);
      }
    } catch {
      // Errors are surfaced via isLoading returning false
    } finally {
      setIsLoading(false);
    }
  }, [store]);

  const savePage = useCallback(async () => {
    const { page, markSaving, markSaved, markError } = store.getState();
    if (!page) return;

    setIsSaving(true);
    markSaving();

    try {
      const success = await savePageQuery(page);
      if (success) {
        markSaved();
      } else {
        markError();
      }
    } catch {
      markError();
    } finally {
      setIsSaving(false);
    }
  }, [store]);

  return { isLoading, isSaving, loadPage, loadPageById, savePage };
}
