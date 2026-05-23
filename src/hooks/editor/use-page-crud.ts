import { useState, useCallback, useRef } from "react";
import { fetchPage, savePage as savePageQuery } from "@/lib/supabase/queries";
import { getSupabaseClient } from "@/lib/supabase/client";
import { logger } from "@/lib/logger";
import type { EditorStoreApi } from "@/store/editor-store";

export interface UsePageCrudResult {
  isLoading: boolean;
  isSaving: boolean;
  error: string | null;
  loadPage: () => Promise<void>;
  loadPageById: (pageId: string) => Promise<void>;
  savePage: () => Promise<void>;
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

      if (!rowsError && rows.length > 0) {
        const page = await fetchPage(String(rows[0].id));
        if (page) {
          store.getState().setPage(page);
        } else {
          setError("Failed to load page data. Please try refreshing.");
        }
        return;
      }

      const { data: newPage, error: createError } = await supabase
        .from("pages_v2")
        .insert({
          owner_id: user.id,
          slug: "my-site",
          status: "draft",
          default_locale: "en",
          hero_layout: "centered",
          hero_content: { title: "My Website", tagline: "Welcome" },
          social_links: [],
        })
        .select("id")
        .single();

      if (createError) {
        logger.error("Failed to create page", { code: createError.code, message: createError.message, details: createError.details, hint: createError.hint });
        if (createError.code === "23505") {
          const { data: existingRows } = await supabase
            .from("pages_v2")
            .select("id")
            .eq("owner_id", user.id)
            .order("updated_at", { ascending: false })
            .limit(1);

          if (existingRows && existingRows.length > 0) {
            const page = await fetchPage(String(existingRows[0].id));
            if (page) {
              store.getState().setPage(page);
              return;
            }
          }
          setError("Failed to load page data. Please try refreshing.");
          return;
        }
        throw createError;
      }

      await supabase
        .from("page_settings")
        .insert({ page_id: newPage.id, settings: {} });

      const page = await fetchPage(String(newPage.id));
      if (page) {
        store.getState().setPage(page);
      } else {
        setError("Failed to load page data after creation. Please try refreshing.");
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

  return { isLoading, isSaving, error, loadPage, loadPageById, savePage };
}
