-- Immutable published-version history for the editor (Phase 3, B1).
--
-- One row per SUCCESSFUL publish (the export worker inserts it on the terminal
-- success state: `generated` for no-repo exports, `done` after a repo push) plus
-- one auto-snapshot of the current draft taken immediately before a Restore (so
-- a restore is itself reversible). `content` holds the assembled app `Page`
-- (rpcResponseToAppPage output) — the SAME shape buildSaveFullPagePayload turns
-- into a save_full_page_service write, so a snapshot restores cleanly. `version`
-- is pages_v2.version at capture time; `published_at` is when it shipped.
--
-- WRITES ARE SERVICE-ROLE ONLY. The export worker and the collab restore path
-- both use the service-role client (bypasses RLS); no INSERT/UPDATE/DELETE policy
-- is defined, so anon/authenticated can never write. RLS adds a scoped SELECT so
-- any page EDITOR can list the page's versions — via the same self-scoped
-- current_user_can_edit_page(page_id) wrapper the sibling child-table policies and
-- the web authorizeOwnership gate use (see 20260915130000). Mirrors page_ydoc's
-- service-role-only model (20260917010000) but with that read gate added.
--
-- RETENTION: pruned at insert time by the writer (DELETE rows older than 30 days
-- for the page). There is deliberately NO scheduler — pg-boss runs schedule:false.
BEGIN;

CREATE TABLE public.page_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id uuid NOT NULL REFERENCES public.pages_v2(id) ON DELETE CASCADE,
  created_by uuid,
  published_at timestamptz NOT NULL,
  version bigint,
  content jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- The listing query is "recent versions for this page": page_id equality +
-- created_at DESC. This composite index serves both the SELECT and the
-- retention DELETE (page_id + created_at range).
CREATE INDEX idx_page_snapshots_page_created
  ON public.page_snapshots (page_id, created_at DESC);

-- RLS on, client writes denied (no write policy), editors may read their page's
-- history. REVOKE the default table grants from the client roles, then GRANT
-- SELECT back to authenticated so the scoped read policy can take effect (a
-- policy filters rows but the role still needs the table-level SELECT privilege).
-- anon gets no grant and no policy -> denied. service_role bypasses RLS entirely.
ALTER TABLE public.page_snapshots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.page_snapshots FROM anon, authenticated;
GRANT SELECT ON public.page_snapshots TO authenticated;

CREATE POLICY "Editors can view page snapshots" ON public.page_snapshots
  FOR SELECT
  USING (public.current_user_can_edit_page(page_id));

COMMIT;
