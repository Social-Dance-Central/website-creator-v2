-- Claude's draft edits (Claude connector tool edit_draft; editor: the "Changed by Claude" list).
--
-- The owner asks their Claude to fix a site's titles, descriptions, search setup, business
-- details, alt text and page text before the visibility check. The connector sends those edits
-- to the collaboration server (POST /api/draft-edits), which writes them into the page's live
-- draft like one more co-editor; nothing is published until a person presses Publish. Each
-- applied edit is logged here with its old value, so the editor can list what Claude changed
-- and undo any one of them (the Undo writes the old value back through the editor itself).
--
-- Read, log, mark undone and clear: whoever can edit the page (current_user_can_edit_page). A
-- logged edit always names the person whose Claude made it (edited_by = the caller, enforced by
-- the insert policy whatever path writes the row), and only undone_at / undone_by may change
-- afterwards (column grant). The log is data every editor of the page may read; it is never
-- sent to an assistant as instructions. Old rows are trimmed when new ones are logged
-- (log_page_draft_edits keeps 30 days and at most 200 rows per page).
BEGIN;

CREATE TABLE public.page_draft_edits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id uuid NOT NULL REFERENCES public.pages_v2(id) ON DELETE CASCADE,
  -- One edit_draft call: the editor groups its edits under one heading.
  batch_id uuid NOT NULL,
  target text NOT NULL CHECK (char_length(target) BETWEEN 1 AND 300),
  before_value text NOT NULL CHECK (char_length(before_value) <= 200000),
  after_value text NOT NULL CHECK (char_length(after_value) <= 200000),
  reason text CHECK (reason IS NULL OR char_length(reason) <= 500),
  edited_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  edited_at timestamptz NOT NULL DEFAULT now(),
  undone_at timestamptz,
  undone_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE INDEX page_draft_edits_page_recent ON public.page_draft_edits (page_id, edited_at DESC);

ALTER TABLE public.page_draft_edits ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Page editors read draft edits" ON public.page_draft_edits
  FOR SELECT TO authenticated
  USING (public.current_user_can_edit_page(page_id));

CREATE POLICY "Page editors log their own draft edits" ON public.page_draft_edits
  FOR INSERT TO authenticated
  WITH CHECK (edited_by = auth.uid() AND undone_at IS NULL AND public.current_user_can_edit_page(page_id));

CREATE POLICY "Page editors mark draft edits undone" ON public.page_draft_edits
  FOR UPDATE TO authenticated
  USING (public.current_user_can_edit_page(page_id))
  WITH CHECK (public.current_user_can_edit_page(page_id) AND (undone_by IS NULL OR undone_by = auth.uid()));

CREATE POLICY "Page editors clear draft edits" ON public.page_draft_edits
  FOR DELETE TO authenticated
  USING (public.current_user_can_edit_page(page_id));

REVOKE ALL ON public.page_draft_edits FROM anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.page_draft_edits TO authenticated;
GRANT UPDATE (undone_at, undone_by) ON public.page_draft_edits TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.page_draft_edits TO service_role;

-- The connector logs one edit_draft call. SECURITY INVOKER: the policies above decide who may,
-- so a page the caller cannot edit fails with the row-level security error (42501).
-- p_edits: [{ "target": text, "before": text, "after": text }]. Trims the page's log first.
CREATE OR REPLACE FUNCTION public.log_page_draft_edits(
  p_page_id uuid,
  p_batch_id uuid,
  p_reason text,
  p_edits jsonb
)
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  inserted integer;
BEGIN
  IF jsonb_typeof(p_edits) IS DISTINCT FROM 'array' OR jsonb_array_length(p_edits) > 40 THEN
    RAISE EXCEPTION 'p_edits must be an array of at most 40 edits' USING ERRCODE = '22023';
  END IF;

  DELETE FROM public.page_draft_edits d
  WHERE d.page_id = p_page_id
    AND (d.edited_at < now() - interval '30 days'
      OR d.id IN (
        SELECT k.id FROM public.page_draft_edits k
        WHERE k.page_id = p_page_id
        ORDER BY k.edited_at DESC
        OFFSET 200
      ));

  INSERT INTO public.page_draft_edits (page_id, batch_id, target, before_value, after_value, reason, edited_by, edited_at)
  SELECT p_page_id, p_batch_id, e->>'target', coalesce(e->>'before', ''), coalesce(e->>'after', ''),
         nullif(left(p_reason, 500), ''), auth.uid(), clock_timestamp()
  FROM jsonb_array_elements(p_edits) AS e;
  GET DIAGNOSTICS inserted = ROW_COUNT;
  RETURN inserted;
END;
$$;

REVOKE ALL ON FUNCTION public.log_page_draft_edits(uuid, uuid, text, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.log_page_draft_edits(uuid, uuid, text, jsonb) FROM anon;
GRANT EXECUTE ON FUNCTION public.log_page_draft_edits(uuid, uuid, text, jsonb) TO authenticated, service_role;

COMMIT;
