import { useParams } from "react-router";
import { useState, useEffect } from "react";
import { getSupabaseClient } from "@/lib/supabase/client";
import { fetchPage as fetchFullPage } from "@/lib/supabase/queries";
import { LoadingScreen } from "@/components/shared/LoadingScreen";
import NotFound from "./NotFound";
import { PublicLanding } from "@/components/public/PublicLanding";
import { generateSlug } from "@/lib/slug";
import type { Page } from "@/types";

// Bounded re-session on an authority-revoked eviction (epoch bump on
// rollback/restore). Mirrors the editor store's Phase 0 guard intent but far
// simpler: at most this many rebuilds before the preview gives up going live and
// falls back to the last-saved render (never gets stuck in a reconnect storm).
const PREVIEW_RESESSION_MAX_ATTEMPTS = 2;

const PagePreview = () => {
  const { slug } = useParams<{ slug: string }>();
  // The last-saved render (pages_v2). Always the fallback: public/anonymous
  // viewers, collab-off builds, non-editors, and any live-connection failure.
  const [savedPage, setSavedPage] = useState<Page | null>(null);
  // The LIVE render, materialized from the shared Y.Doc when the viewer can edit
  // the page in collab mode. Wins over `savedPage` while present.
  const [livePage, setLivePage] = useState<Page | null>(null);
  const [resolvedPageId, setResolvedPageId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  // ── Fallback path: resolve slug → page id and fetch the last-saved page ──────
  // Unchanged behavior for everyone (public/anonymous included).
  useEffect(() => {
    const supabase = getSupabaseClient();
    const fetchPage = async () => {
      if (!slug) {
        setNotFound(true);
        setIsLoading(false);
        return;
      }

      try {
        const { data, error } = await supabase
          .from("pages_v2")
          .select("id, title");

        if (error) {
          setNotFound(true);
          setIsLoading(false);
          return;
        }

        const matched = (data as { id: string; title: string | null }[]).find(
          (p) => generateSlug(p.title ?? "") === slug,
        );

        if (!matched) {
          setNotFound(true);
          setIsLoading(false);
          return;
        }

        // Hydrate via the get_full_page RPC + adapter so sections and their nav
        // fields are unpacked (a raw select returns no joined sections).
        const hydrated = await fetchFullPage(matched.id);
        if (hydrated) {
          setSavedPage(hydrated);
          setResolvedPageId(matched.id);
        } else {
          setNotFound(true);
        }
      } catch {
        setNotFound(true);
      } finally {
        setIsLoading(false);
      }
    };

    void fetchPage();
  }, [slug]);

  // ── Live path (collab): observe the shared Y.Doc so an editor previewing the
  // page sees UNSAVED edits, not just the last Save. Read-only: it never mutates
  // the doc and never broadcasts a presence identity, so it can't look like an
  // active editor. Anyone who is not an authenticated editor of this page — or
  // any connection failure — silently keeps the last-saved fallback above.
  useEffect(() => {
    if (!resolvedPageId) return;

    let cancelled = false;
    const isCancelled = (): boolean => cancelled;
    let cleanup: (() => void) | null = null;

    // Flag gate — deliberately the INLINE `import.meta.env` check, not the
    // `YJS_EDITOR_ENABLED` const from flag.ts. Vite only tree-shakes a dynamic
    // `import()` out of a default build when its guarding condition is a literal
    // `import.meta.env.*` comparison at the import site; routing the flag through
    // a cross-module const defeats that and would ship the `@hocuspocus/provider`
    // + `yjs` chunks into the public bundle. With the flag off this folds to
    // `if (false) { … }` and those chunks are dropped entirely (matches the
    // collab-provider FLAG-OFF invariant). The preview only goes live with collab.
    if (import.meta.env.VITE_YJS_EDITOR === "true") void (async () => {
      const supabase = getSupabaseClient();
      const { data: { session } } = await supabase.auth.getSession();
      // Anonymous viewer ⇒ no token ⇒ stay on the last-saved fallback.
      if (isCancelled() || !session?.access_token) return;

      // Lazy-load the collab machinery only once we know we might go live.
      const [{ createCollabProvider, fetchCollabSession, isAuthorityRevokedClose },
        Y,
        { yDocToPage }] = await Promise.all([
        import("@/lib/editor/yjs/collab-provider"),
        import("yjs"),
        import("@/lib/editor/yjs/page-ydoc"),
      ]);
      if (isCancelled()) return;

      const pageId = resolvedPageId;
      // Function token: each (re)connect resolves a FRESH Supabase access token
      // so a background refresh is picked up automatically (see CollabToken).
      const tokenProvider = async (): Promise<string> => {
        const { data } = await getSupabaseClient().auth.getSession();
        return data.session?.access_token ?? "";
      };

      let doc: InstanceType<typeof Y.Doc> | null = null;
      let handle: { destroy: () => void } | null = null;
      let attempts = 0;
      let disposed = false;

      const materialize = (): void => {
        if (disposed || cancelled || !doc) return;
        setLivePage(yDocToPage(doc));
      };

      const teardown = (): void => {
        disposed = true;
        if (handle) {
          handle.destroy();
          handle = null;
        }
        if (doc) {
          doc.off("update", materialize);
          doc.destroy();
          doc = null;
        }
      };

      // Give up on live and revert to the last-saved fallback for the rest of the
      // session (e.g. auth revoked, storm cap hit, or a hard connection failure).
      const fallBack = (): void => {
        teardown();
        if (!cancelled) setLivePage(null);
      };

      const bootstrap = async (): Promise<void> => {
        // AUTHZ GATE: the collab session POST is the same authorization the
        // editor uses — it 403s for non-editors, so a throw here means "not
        // allowed to edit" (or the service is down) ⇒ fall back, never go live.
        let authority: { authorityEpoch: number };
        try {
          authority = await fetchCollabSession({ pageId, token: tokenProvider });
        } catch {
          fallBack();
          return;
        }
        if (disposed || cancelled) return;

        doc = new Y.Doc();
        // Re-render on every server update (the server hydrates via
        // onLoadDocument, then streams collaborators' unsaved edits).
        doc.on("update", materialize);

        handle = createCollabProvider({
          pageId,
          authorityEpoch: authority.authorityEpoch,
          doc,
          token: tokenProvider,
          // NO `user`: the preview never writes an Awareness identity, so
          // derivePresenceList excludes it and it never appears as an editor.
          onSynced: (isSynced) => {
            if (disposed || cancelled) return;
            // Only surface content once the server has hydrated the doc, so we
            // never flash an empty page before first sync.
            if (isSynced) materialize();
          },
          onAuthenticationFailed: () => { fallBack(); },
          onClose: (reason, code) => {
            if (disposed || cancelled) return;
            // Authority-revoked eviction (epoch bump): the room name embeds the
            // epoch, so reconnecting to the same room is futile — rebuild with a
            // fresh session to learn the new generation. Bounded to avoid storms.
            if (isAuthorityRevokedClose(reason, code)
              && attempts < PREVIEW_RESESSION_MAX_ATTEMPTS) {
              attempts += 1;
              if (handle) { handle.destroy(); handle = null; }
              if (doc) { doc.off("update", materialize); doc.destroy(); doc = null; }
              void bootstrap();
              return;
            }
            // Any other close (or the storm cap) ⇒ graceful fallback. A transient
            // transport drop before this fires is auto-reconnected by Hocuspocus.
            if (reason) fallBack();
          },
        });
      };

      cleanup = teardown;
      await bootstrap();
    })();

    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [resolvedPageId]);

  if (isLoading) {
    return <LoadingScreen />;
  }

  const page = livePage ?? savedPage;
  if (notFound || !page) {
    return <NotFound />;
  }

  return <PublicLanding page={page} />;
};

export default PagePreview;
