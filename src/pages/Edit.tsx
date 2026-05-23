/**
 * @file Edit.tsx
 * @description Route component for the editor. Checks Supabase auth,
 * redirects to sign-in if unauthenticated, and renders EditorLayout.
 */

import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useAuthStore } from "@/store";
import { createEditorStore } from "@/store";
import { usePageCrud } from "@/hooks/editor/use-page-crud";
import { checkIsAdmin } from "@/lib/supabase/queries";
import { EditorLayout } from "@/components/editor/EditorLayout";
import { LoadingScreen } from "@/components/shared/LoadingScreen";
import type { EditorStoreApi } from "@/store";

export default function Edit() {
  const navigate = useNavigate();
  const { setUser, setLoading, setInitialized, isInitialized } = useAuthStore();
  const [isAuthChecked, setIsAuthChecked] = useState(false);

  const storeApiRef = useRef<EditorStoreApi | null>(null);
  if (!storeApiRef.current) {
    storeApiRef.current = createEditorStore();
  }

  const { isLoading: isPageLoading, error: pageError, loadPage } = usePageCrud(storeApiRef.current);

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

  // Load page data after auth succeeds
  useEffect(() => {
    if (isAuthChecked) {
      void loadPage();
    }
  }, [isAuthChecked, loadPage]);

  if (!isAuthChecked || isPageLoading) {
    return <LoadingScreen message="Loading editor..." />;
  }

  if (pageError) {
    return (
      <div className="flex items-center justify-center h-screen">
        <div className="text-center space-y-2">
          <p className="text-destructive font-medium">{pageError}</p>
          <button
            className="text-sm text-muted-foreground underline"
            onClick={() => void loadPage()}
          >
            Try again
          </button>
        </div>
      </div>
    );
  }

  return <EditorLayout storeApi={storeApiRef.current} />;
}
