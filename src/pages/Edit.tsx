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
import { usePageCrud } from "@/hooks/editor/use-page-crud";
import { checkIsAdmin, createPage, listMyPages } from "@/lib/supabase/queries";
import type { PageSummary } from "@/lib/supabase/queries";
import { EditorLayout } from "@/components/editor/EditorLayout";
import { EditorErrorBoundary } from "@/components/editor/EditorErrorBoundary";
import { LoadingScreen } from "@/components/shared/LoadingScreen";
import type { EditorStoreApi } from "@/store";

export default function Edit() {
  const navigate = useNavigate();
  const { pageId } = useParams<{ pageId: string }>();
  const { setUser, setLoading, setInitialized, isInitialized, isAdmin } = useAuthStore();
  const [isAuthChecked, setIsAuthChecked] = useState(false);
  const [pages, setPages] = useState<PageSummary[]>([]);

  const storeApiRef = useRef<EditorStoreApi | null>(null);
  if (!storeApiRef.current) {
    storeApiRef.current = createEditorStore();
  }

  const {
    isLoading: isPageLoading,
    error: pageError,
    loadPage,
    loadPageById,
  } = usePageCrud(storeApiRef.current);

  const refreshPages = useCallback(async () => {
    const list = await listMyPages(useAuthStore.getState().isAdmin);
    setPages(list);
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
        if (!isInitialized) setInitialized();
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [navigate, setUser, setLoading, setInitialized, isInitialized]);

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

  if (!isAuthChecked || isPageLoading) {
    return <LoadingScreen message="Loading editor..." />;
  }

  if (pageError) {
    return (
      <div className="flex items-center justify-center h-screen">
        <div className="text-center space-y-2">
          <p className="text-destructive font-medium">{pageError}</p>
          <div className="flex items-center justify-center gap-4">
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
          skipBackupRecovery={skipBackupRecovery}
          onBackupRecoveryResolved={onBackupRecoveryResolved}
        />
      )}
    </EditorErrorBoundary>
  );
}
