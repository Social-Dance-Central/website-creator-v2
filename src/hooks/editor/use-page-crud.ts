import { useState, useCallback, useRef, useEffect } from "react";
import { fetchEditorPage, invalidateEditorData } from "@/lib/editor/server-state";
import { toast } from "sonner";
import { i18nextEditor } from "@/i18n/i18n";
import { savePage as savePageQuery, SaveConflictError } from "@/lib/supabase/queries";
import { getSupabaseClient } from "@/lib/supabase/client";
import { awaitWithSignal } from "@/lib/operation-timeout";
import { logger } from "@/lib/logger";
import { useAuthStore, useUIStore } from "@/store";
import type { EditorStoreApi } from "@/store/editor-store";
import { getCollabStore } from "@/store/editor-store.shared";
import { YJS_EDITOR_ENABLED } from "@/lib/editor/yjs/flag";
import type { Page } from "@/types";

const COLLAB_LOAD_TIMEOUT_MS = 15_000;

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

  // FLAG-ON provider mode: bind the store's Y.Doc to the collab service and wait
  // for the server to hydrate it (onLoadDocument) instead of fetching + setPage.
  // The materializer renders `page` once the doc syncs; content is never seeded
  // client-side here (the server owns hydration). Blog posts still load
  // separately (LivePreview's fetchBlogPosts), unchanged.
  const connectViaCollab = useCallback(
    async (pageId: string, requestId: number): Promise<void> => {
      const collab = getCollabStore(store);
      // Defensive: only reachable when the flag is on AND the Y.Doc store is
      // mounted; the Immer store has no `.collab`.
      if (!collab) return;

      const supabase = getSupabaseClient();
      const deadline = Date.now() + COLLAB_LOAD_TIMEOUT_MS;
      const signal = AbortSignal.timeout(COLLAB_LOAD_TIMEOUT_MS);
      const { data: { session } } = await awaitWithSignal(
        supabase.auth.getSession(),
        signal,
        "The collaboration service did not respond. Check your connection and try again.",
      );
      if (requestId !== loadRequestRef.current) return;
      if (!session?.access_token) {
        setError("You're signed out. Please sign in again to edit.");
        return;
      }

      // Pass the token as a function so each (re)connect fetches a FRESH Supabase
      // access token — a background token refresh is picked up on reconnect with
      // no explicit re-wiring (see collab-provider CollabToken).
      const tokenProvider = async (): Promise<string> => {
        const { data } = await awaitWithSignal(
          getSupabaseClient().auth.getSession(),
          AbortSignal.timeout(COLLAB_LOAD_TIMEOUT_MS),
          "The session refresh timed out. Check your connection and try again.",
        );
        return data.session?.access_token ?? "";
      };

      // Presence (C4d): seed the local Awareness identity from the SAME session
      // already fetched above — no extra network round-trip. `user_metadata` is
      // an untyped bag, so its `name`/`full_name` fields are read defensively.
      const metadata = session.user.user_metadata;
      const user = {
        id: session.user.id,
        email: session.user.email,
        name:
          typeof metadata.name === "string"
            ? metadata.name
            : typeof metadata.full_name === "string"
              ? metadata.full_name
              : undefined,
      };

      await collab.getState().connect({
        pageId,
        token: tokenProvider,
        timeoutMs: Math.max(1, deadline - Date.now()),
        user,
      });
      if (requestId !== loadRequestRef.current) return;
      // Fresh baseline + reset preview, mirroring loadPageIntoStore's non-content
      // side effects (the doc itself was hydrated by the server, not setPage).
      store.temporal.getState().clear();
      useUIStore.getState().setPreviewSlug(null);
    },
    [store],
  );

  // Hydrate an already-resolved page id: provider mode when the flag is on and
  // the Y.Doc store is mounted, else the default fetch + setPage path (unchanged).
  const hydrateResolvedPage = useCallback(
    async (pageId: string, requestId: number): Promise<void> => {
      if (YJS_EDITOR_ENABLED && getCollabStore(store)) {
        await connectViaCollab(pageId, requestId);
        return;
      }
      const page = await fetchEditorPage(pageId);
      if (requestId !== loadRequestRef.current) return;
      if (page) {
        loadPageIntoStore(page);
      } else {
        setError("Failed to load page data. Please try refreshing.");
      }
    },
    [store, connectViaCollab, loadPageIntoStore],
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
        await hydrateResolvedPage(String(rows[0].id), requestId);
        return;
      }

      // No owned pages. Only admins may create pages, so non-admins (e.g.
      // invited collaborators landing on the bare /edit route) can't own a
      // page — but they may still be an accepted collaborator on one.
      if (!useAuthStore.getState().isAdmin) {
        // Drop the owner filter and let RLS (owner OR accepted
        // page_collaborators row) scope the result, mirroring listMyPages, so
        // invited editors/viewers land on their shared page instead of a
        // dead-end "no pages" screen.
        const { data: sharedRows, error: sharedError } = await supabase
          .from("pages_v2")
          .select("id, updated_at")
          .order("updated_at", { ascending: false })
          .limit(1);
        if (requestId !== loadRequestRef.current) return;

        if (sharedError) throw sharedError;
        if (sharedRows[0]) {
          await hydrateResolvedPage(String(sharedRows[0].id), requestId);
          return;
        }

        // Truly nothing owned or shared — friendly empty state instead of a
        // failed auto-create against the RLS gate.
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

      await hydrateResolvedPage(String(randomRow.id), requestId);
    } catch (err) {
      if (requestId !== loadRequestRef.current) return;
      if (err && typeof err === "object" && "recoveryData" in err) setRecoveryData(err.recoveryData);
      const message = err instanceof Error ? err.message : typeof err === "object" && err !== null && "message" in err ? String((err as { message: unknown }).message) : String(err);
      logger.error("Failed to load page", { error: message });
      setError("Failed to load page. Please try refreshing.");
    } finally {
      if (requestId === loadRequestRef.current) setIsLoading(false);
    }
  }, [hydrateResolvedPage]);

  const loadPageById = useCallback(async (pageId: string) => {
    const requestId = ++loadRequestRef.current;
    setIsLoading(true);
    setError(null);
    setRecoveryData(null);
    try {
      await hydrateResolvedPage(pageId, requestId);
    } catch (err) {
      if (requestId !== loadRequestRef.current) return;
      if (err && typeof err === "object" && "recoveryData" in err) setRecoveryData(err.recoveryData);
      const message = err instanceof Error ? err.message : "Unknown error";
      logger.error("Failed to load page by id", { pageId, error: message });
      setError("Failed to load page. Please try refreshing.");
    } finally {
      if (requestId === loadRequestRef.current) setIsLoading(false);
    }
  }, [hydrateResolvedPage]);

  const savePage = useCallback((): Promise<boolean> => {
    // COLLAB MODE owns persistence via the server-side projection (Y.Doc →
    // save_full_page_service). The explicit-save affordances (Cmd+S / onSaveNow)
    // must NOT also write via the authenticated save_full_page_v2 — that is a
    // second, racing write path (optimistic-version churn / cross-writer
    // conflicts against the service-role projection). No-op, report success.
    if (YJS_EDITOR_ENABLED && getCollabStore(store)) return Promise.resolve(true);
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
          toast.warning(i18nextEditor.t("Reloaded — this page was updated in another session"), {
            id: `save-conflict-${page.id}`,
            description: i18nextEditor.t("A higher-priority session (the owner or an editor) saved changes; the latest version was loaded."),
          });
          void loadPageById(page.id);
          return false;
        }
      if (err && typeof err === "object" && "recoveryData" in err) setRecoveryData(err.recoveryData);
        const message = err instanceof Error ? err.message : i18nextEditor.t("Couldn't save. Please try again.");
        if (store.getState().page?.id === page.id) {
          markError();
          store.setState({ saveError: message, saveConflict: err instanceof Error && err.name === "SaveConflictError" });
          toast.error(i18nextEditor.t("Couldn't save"), { description: message });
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
