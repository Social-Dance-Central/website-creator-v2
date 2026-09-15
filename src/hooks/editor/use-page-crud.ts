import { useState, useCallback, useRef, useEffect } from "react";
import { fetchEditorPage, invalidateEditorData } from "@/lib/editor/server-state";
import { toast } from "sonner";
import { savePage as savePageQuery, SaveConflictError } from "@/lib/supabase/queries";
import { getSupabaseClient } from "@/lib/supabase/client";
import { logger } from "@/lib/logger";
import { useAuthStore, useUIStore } from "@/store";
import type { EditorStoreApi } from "@/store/editor-store";
import type { Page } from "@/types";

export interface UsePageCrudResult {
  isLoading: boolean;
  isSaving: boolean;
  error: string | null;
  recoveryData: unknown;
  loadPage: () => Promise<void>;
  loadPageById: (pageId: string) => Promise<void>;
  /**
   * Save the live page. Returns `false` for two distinct reasons a caller may
   * need to tell apart: a hard failure (network/validation/version-conflict
   * error — `error`/`saveConflict` state is set, a toast already fired), OR a
   * "soft" false where the save itself succeeded but `store.getState().page`
   * had already moved on to a newer edit by the time the RPC resolved (no
   * error, nothing to surface — the newer edit's own save is what matters).
   * Also resolves `false` synchronously with no error when there is no page
   * to save or a prior conflict is still unresolved. Callers that only care
   * about "did my in-flight save actually persist" (e.g. publish, which
   * re-checks `store.getState().page !== page` itself) should not treat every
   * `false` as an error to report.
   */
  savePage: () => Promise<boolean>;
}

// More than one hook instance can save through the same editor store.
const activeSaves = new WeakMap<EditorStoreApi, Promise<boolean>>();

export function usePageCrud(store: EditorStoreApi): UsePageCrudResult {
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [recoveryData, setRecoveryData] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);
  const loadRequestRef = useRef(0);

  useEffect(() => () => {
    loadRequestRef.current += 1;
  }, []);

  // Load a page into the store, then reset the undo history. Switching/loading
  // a page starts a fresh baseline — the previous page's temporal snapshots must
  // not survive into the newly loaded page, or "go back" would revert into it.
  // Clearing must happen after setPage: setPage mutates the tracked `page`, which
  // pushes the prior state onto pastStates; clear() then empties past + future.
  const loadPageIntoStore = useCallback(
    (page: Page) => {
      const state = store.getState();
      if (state.page?.id === page.id && state.saveStatus !== "clean") return;
      store.getState().setPage(page);
      store.temporal.getState().clear();
      // Switching/loading a page must start on the main/home page. The previous
      // page's previewSlug points at a sub-page that usually doesn't exist here,
      // which would render "Section not found" in the live preview.
      useUIStore.getState().setPreviewSlug(null);
      // Same reasoning for the selected section: activeSectionId is a UI-store
      // singleton, so a stale id from the previous page survives the switch and
      // "scroll to section" silently no-ops against a section that isn't here.
      useUIStore.getState().setActiveSectionId(null);
    },
    [store],
  );

  const loadPage = useCallback(async () => {
    const requestId = ++loadRequestRef.current;
    setIsLoading(true);
    setError(null);
    setRecoveryData(null);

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
      if (requestId !== loadRequestRef.current) return;

      if (rowsError) throw rowsError;
      if (rows[0]) {
        const page = await fetchEditorPage(String(rows[0].id));
        if (requestId !== loadRequestRef.current) return;
        if (page) {
          loadPageIntoStore(page);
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
      if (requestId !== loadRequestRef.current) return;

      if (anyError) throw anyError;
      if (anyRows.length === 0) {
        setError("There are no pages yet. Create your first page to get started.");
        return;
      }

      // Deliberately non-deterministic: there is no admin page-picker UI yet, so
      // this is a stopgap to land admins on *some* real page rather than a dead
      // end. Don't "fix" this into a stable/first-row pick without adding a
      // proper picker — the randomness itself isn't the bug.
      const randomRow = anyRows[Math.floor(Math.random() * anyRows.length)];
      if (!randomRow) {
        setError("Failed to load page data. Please try refreshing.");
        return;
      }

      const page = await fetchEditorPage(String(randomRow.id));
      if (requestId !== loadRequestRef.current) return;
      if (page) {
        loadPageIntoStore(page);
      } else {
        setError("Failed to load page data. Please try refreshing.");
      }
    } catch (err) {
      if (requestId !== loadRequestRef.current) return;
      if (err && typeof err === "object" && "recoveryData" in err) setRecoveryData(err.recoveryData);
      const message = err instanceof Error ? err.message : typeof err === "object" && err !== null && "message" in err ? String((err as { message: unknown }).message) : String(err);
      logger.error("Failed to load page", { error: message });
      setError("Failed to load page. Please try refreshing.");
    } finally {
      if (requestId === loadRequestRef.current) setIsLoading(false);
    }
  }, [loadPageIntoStore]);

  const loadPageById = useCallback(async (pageId: string) => {
    const requestId = ++loadRequestRef.current;
    setIsLoading(true);
    setError(null);
    setRecoveryData(null);
    try {
      const page = await fetchEditorPage(pageId);
      if (requestId !== loadRequestRef.current) return;
      if (page) {
        loadPageIntoStore(page);
      } else {
        setError("Failed to load page data. Please try refreshing.");
      }
    } catch (err) {
      if (requestId !== loadRequestRef.current) return;
      if (err && typeof err === "object" && "recoveryData" in err) setRecoveryData(err.recoveryData);
      const message = err instanceof Error ? err.message : "Unknown error";
      logger.error("Failed to load page by id", { pageId, error: message });
      setError("Failed to load page. Please try refreshing.");
    } finally {
      if (requestId === loadRequestRef.current) setIsLoading(false);
    }
  }, [loadPageIntoStore]);

  const savePage = useCallback((): Promise<boolean> => {
    const active = activeSaves.get(store);
    if (active) return active;
    const { page, persistedPage, saveConflict, markSaving, markSaved, markError } = store.getState();
    if (!page || saveConflict) return Promise.resolve(false);
    const operation = (async () => {
      setIsSaving(true); markSaving();
      try {
        const version = await savePageQuery(page, persistedPage ?? page);
        markSaved(page, version);
        void invalidateEditorData();
        return store.getState().page === page;
      } catch (err) {
        // A save conflict now means a HIGHER-priority session (owner > editor >
        // admin) saved first — the server only rejects a lower-priority writer.
        // Reload the latest (adopting those changes) and warn, instead of blocking:
        // the higher-priority edits win by policy. (Same/higher priority, e.g. the
        // owner's own tabs, never conflict — the RPC lets them overwrite.)
        if (err instanceof SaveConflictError && store.getState().page?.id === page.id) {
          toast.warning("Reloaded — this page was updated in another session", {
            id: `save-conflict-${page.id}`,
            description: "A higher-priority session (the owner or an editor) saved changes; the latest version was loaded.",
          });
          void loadPageById(page.id);
          return false;
        }
      if (err && typeof err === "object" && "recoveryData" in err) setRecoveryData(err.recoveryData);
        const message = err instanceof Error ? err.message : "Couldn't save. Please try again.";
        if (store.getState().page?.id === page.id) {
          markError();
          store.setState({ saveError: message, saveConflict: err instanceof Error && err.name === "SaveConflictError" });
          toast.error("Couldn't save", { description: message });
        }
        return false;
      } finally { setIsSaving(false); }
    })();
    activeSaves.set(store, operation);
    void operation.finally(() => activeSaves.delete(store));
    return operation;
  }, [store, loadPageById]);

  return { isLoading, isSaving, error, recoveryData, loadPage, loadPageById, savePage };
}
