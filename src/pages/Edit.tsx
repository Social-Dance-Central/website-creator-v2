/**
 * @file Edit.tsx
 * @description Route component for the editor. Checks Supabase auth,
 * redirects to sign-in if unauthenticated, and renders EditorLayout.
 * Supports multi-page: `/edit/:pageId` loads a specific page (deep-linkable),
 * Bare `/edit` loads the most-recent owned page; admins without owned pages
 * fall back to an existing page. An empty account gets an explicit empty state.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useAuthStore } from "@/store";
import { createEditorStore } from "@/store";
import { getCollabStore } from "@/store/editor-store.shared";
import { usePageCrud } from "@/hooks/editor/use-page-crud";
import { checkIsAdmin, createPage } from "@/lib/supabase/queries";
import { fetchEditorPages } from "@/lib/editor/server-state";
import type { PageSummary } from "@/lib/supabase/queries";
import { EditorLayout } from "@/components/editor/EditorLayout";
import { EditorErrorBoundary } from "@/components/editor/EditorErrorBoundary";
import { LoadingScreen } from "@/components/shared/LoadingScreen";
import type { EditorStoreApi } from "@/store";

export default function Edit() {
  const navigate = useNavigate();
  const { pageId } = useParams<{ pageId: string }>();
  const { setUser, setLoading, setInitialized, isAdmin } = useAuthStore();
  const [isAuthChecked, setIsAuthChecked] = useState(false);
  const [pages, setPages] = useState<PageSummary[]>([]);

  const storeApiRef = useRef<EditorStoreApi | null>(null);
  if (!storeApiRef.current) {
    storeApiRef.current = createEditorStore();
  }

  // Tear down the collab provider (flag-ON only) when the editor route unmounts,
  // releasing the websocket + doc listeners. A no-op on the default Immer store
  // (no `.collab` slice), so the flag-OFF path is unaffected.
  useEffect(() => {
    const store = storeApiRef.current;
    return () => {
      if (store) getCollabStore(store)?.getState().disconnect();
    };
  }, []);

  const {
    isLoading: isPageLoading,
    error: pageError,
    recoveryData,
    loadPage,
    loadPageById,
  } = usePageCrud(storeApiRef.current);

  // Latch once the FIRST page load completes so subsequent page switches don't
  // blank the whole editor behind a full-screen loader — they keep the chrome
  // mounted and show an in-content switching overlay instead. Latching on the
  // loading true→false transition (not on `store.page`) is deliberate: in collab
  // mode the materialized page is transiently emptied mid-switch, which must not
  // reset "has ever loaded".
  const [hasEverLoaded, setHasEverLoaded] = useState(false);
  const wasPageLoadingRef = useRef(false);
  useEffect(() => {
    if (wasPageLoadingRef.current && !isPageLoading && !pageError) {
      setHasEverLoaded(true);
    }
    wasPageLoadingRef.current = isPageLoading;
  }, [isPageLoading, pageError]);

  const refreshPages = useCallback(async () => {
    try { setPages(await fetchEditorPages(true)); }
    catch { toast.error("Could not load the page list. Please try again."); }
  }, []);

  useEffect(() => {
    const supabase = getSupabaseClient();

    const checkAuth = async () => {
      setLoading(true);
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (!session) {
          void navigate("/sign-in");
          return;
        }

        setUser(session.user);
        setInitialized();
        const isAdmin = await checkIsAdmin(session.user.id);
        useAuthStore.getState().setAdmin(isAdmin);
        setIsAuthChecked(true);
      } catch {
        void navigate("/sign-in");
      } finally {
        setLoading(false);
      }
    };

    void checkAuth();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session) {
        void navigate("/sign-in");
      } else {
        setUser(session.user);
        // Read live from the store rather than a closed-over `isInitialized`
        // (it's deliberately NOT a dep below — that value flips to true inside
        // this same effect via checkAuth/setInitialized, and listing it would
        // re-run the effect, re-subscribing onAuthStateChange and re-firing a
        // second getSession + checkIsAdmin per navigate).
        if (!useAuthStore.getState().isInitialized) setInitialized();
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [navigate, setUser, setLoading, setInitialized]);

  // Load page data after auth succeeds. Re-runs when the :pageId param changes
  // so the URL stays the source of truth (deep-linkable + refresh-safe).
  useEffect(() => {
    if (!isAuthChecked) return;
    if (pageId) {
      void loadPageById(pageId);
    } else {
      void loadPage();
    }
  }, [isAuthChecked, pageId, loadPage, loadPageById]);

  // Load the page list once auth is ready (and refresh after create).
  useEffect(() => {
    if (isAuthChecked) void refreshPages();
  }, [isAuthChecked, refreshPages]);

  const handleSelectPage = useCallback(
    (id: string) => {
      void navigate(`/edit/${id}`);
    },
    [navigate],
  );

  const handleCreatePage = useCallback(async () => {
    try {
      const newId = await createPage();
      if (!newId) return;
      await refreshPages();
      void navigate(`/edit/${newId}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to create page";
      toast.error("Couldn't create page", { description: message });
    }
  }, [navigate, refreshPages]);

  // Full-screen loader only for the INITIAL load. Once a page has loaded, a
  // switch keeps the editor mounted (see `isSwitchingPage` below).
  if (!isAuthChecked || (isPageLoading && !hasEverLoaded)) {
    return <LoadingScreen message="Loading editor..." />;
  }

  if (pageError) {
    return (
      <div className="flex items-center justify-center h-screen">
        <div className="text-center space-y-2">
          <p className="text-destructive font-medium">{pageError}</p>
          <div className="flex items-center justify-center gap-4">
            {recoveryData != null && <button className="text-sm underline" onClick={() => {
              const url = URL.createObjectURL(new Blob([JSON.stringify(recoveryData, null, 2)], { type: "application/json" }));
              const link = document.createElement("a"); link.href = url; link.download = `page-${pageId ?? "recovery"}.json`; link.click();
              setTimeout(() => { URL.revokeObjectURL(url); }, 1000);
            }}>Download original data</button>}
            <button
              className="text-sm text-muted-foreground underline"
              onClick={() => { if (pageId) { void loadPageById(pageId); } else { void loadPage(); } }}
            >
              Try again
            </button>
            {isAdmin && (
              <button
                className="text-sm text-primary underline"
                onClick={() => { void handleCreatePage(); }}
              >
                Create page
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const storeApi = storeApiRef.current;
  return (
    <EditorErrorBoundary storeApi={storeApi} variant="screen">
      {(skipBackupRecovery, onBackupRecoveryResolved) => (
        <EditorLayout
          storeApi={storeApi}
          pages={pages}
          onSelectPage={handleSelectPage}
          onCreatePage={() => { void handleCreatePage(); }}
          isSwitchingPage={isPageLoading}
          skipBackupRecovery={skipBackupRecovery}
          onBackupRecoveryResolved={onBackupRecoveryResolved}
        />
      )}
    </EditorErrorBoundary>
  );
}
