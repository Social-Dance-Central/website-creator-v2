import { useState, useCallback, useRef, useEffect } from "react";
import { getSupabaseClient } from "@/lib/supabase/client";
import { awaitWithSignal } from "@/lib/operation-timeout";
import { logger } from "@/lib/logger";
import { useAuthStore, useUIStore } from "@/store";
import type { EditorStoreApi } from "@/store/editor-store";

const COLLAB_LOAD_TIMEOUT_MS = 15_000;

export interface UsePageCrudResult {
  isLoading: boolean;
  error: string | null;
  recoveryData: unknown;
  loadPage: () => Promise<void>;
  loadPageById: (pageId: string) => Promise<void>;
}

export function usePageCrud(store: EditorStoreApi): UsePageCrudResult {
  const [isLoading, setIsLoading] = useState(false);
  const [recoveryData, setRecoveryData] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);
  const loadRequestRef = useRef(0);

  useEffect(() => () => {
    loadRequestRef.current += 1;
  }, []);

  // Bind the store's Y.Doc to the collab service and wait for the server to
  // hydrate it (onLoadDocument). The materializer renders `page` once the doc
  // syncs; content is never seeded client-side here (the server owns hydration).
  // Blog posts load separately (LivePreview's fetchBlogPosts).
  const hydrateResolvedPage = useCallback(
    async (pageId: string, requestId: number): Promise<void> => {
      const collab = store.collab;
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
      // Fresh undo baseline + reset preview (the doc itself was hydrated by the
      // server, not seeded client-side).
      store.temporal.getState().clear();
      useUIStore.getState().setPreviewSlug(null);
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

  return { isLoading, error, recoveryData, loadPage, loadPageById };
}
