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
import { EditorLayout } from "@/components/editor/EditorLayout";
import type { EditorStoreApi } from "@/store";

function LoadingScreen() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-background">
      <div className="flex flex-col items-center gap-3">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        <p className="text-sm text-muted-foreground">Loading editor...</p>
      </div>
    </div>
  );
}

export default function Edit() {
  const navigate = useNavigate();
  const { setUser, setLoading, setInitialized, isInitialized } = useAuthStore();
  const [isAuthChecked, setIsAuthChecked] = useState(false);

  // Stable editor store instance — created once per mount
  const storeApiRef = useRef<EditorStoreApi | null>(null);
  if (!storeApiRef.current) {
    storeApiRef.current = createEditorStore();
  }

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

  if (!isAuthChecked) {
    return <LoadingScreen />;
  }

  return <EditorLayout storeApi={storeApiRef.current} />;
}
