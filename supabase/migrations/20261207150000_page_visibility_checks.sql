-- Search & AI visibility checks (editor: Analytics tab → Search & AI visibility; Claude connector).
--
-- The editor writes a check for a page: the site's address and the prompt that tells an
-- assistant exactly which searches to run. Claude, connected to the editor as a custom
-- connector (server/web/mcp), reads that check with the owner's own sign-in, runs the
-- searches and hands the answer back; the editor then shows it. One row per page: asking
-- again replaces the prompt and keeps the last answer until the new one arrives.
--
--   request_id    names the request; the prompt carries it and an answer must name it, so an
--                 answer to an earlier request never completes a newer one
--   requested_at  when the editor last asked (database clock)
--   answered_at   when the last answer was stored (database clock)
--   waiting       answered_at IS NULL OR answered_at < requested_at
--
-- Read: whoever can edit the page (owner, accepted owner/editor collaborators, admins),
-- through current_user_can_edit_page. Write: the same people, and a check always belongs to
-- the person who asked for it (requested_by = the caller, enforced by the policies whatever
-- path writes the row). The prompt is instructions for an assistant, so the connector hands a
-- check only to the person whose own editor wrote it, and only that person can answer it: a
-- co-editor cannot put words into the owner's assistant, nor file an answer under the owner's
-- check. Asking again makes the check the new asker's. The answer itself is data every editor
-- of the page may read. The two functions below stamp both clocks from the database, so
-- "waiting" does not depend on a browser's clock.
BEGIN;

CREATE TABLE public.page_visibility_checks (
  page_id uuid PRIMARY KEY REFERENCES public.pages_v2(id) ON DELETE CASCADE,
  site text NOT NULL CHECK (char_length(site) BETWEEN 1 AND 2048),
  prompt text NOT NULL CHECK (char_length(prompt) BETWEEN 1 AND 40000),
  requested_at timestamptz NOT NULL DEFAULT now(),
  requested_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  request_id uuid NOT NULL,
  report jsonb CHECK (report IS NULL OR (jsonb_typeof(report) = 'object' AND octet_length(report::text) <= 262144)),
  answered_at timestamptz,
  CONSTRAINT page_visibility_checks_answer_pair CHECK ((report IS NULL) = (answered_at IS NULL))
);

ALTER TABLE public.page_visibility_checks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Page editors read visibility checks" ON public.page_visibility_checks
  FOR SELECT TO authenticated
  USING (public.current_user_can_edit_page(page_id));

-- A written row is always the writer's own check: nobody can store or change a prompt under
-- another person's name.
CREATE POLICY "Page editors request visibility checks" ON public.page_visibility_checks
  FOR INSERT TO authenticated
  WITH CHECK (requested_by = auth.uid() AND public.current_user_can_edit_page(page_id));

CREATE POLICY "Page editors update visibility checks" ON public.page_visibility_checks
  FOR UPDATE TO authenticated
  USING (public.current_user_can_edit_page(page_id))
  WITH CHECK (requested_by = auth.uid() AND public.current_user_can_edit_page(page_id));

CREATE POLICY "Page editors delete visibility checks" ON public.page_visibility_checks
  FOR DELETE TO authenticated
  USING (public.current_user_can_edit_page(page_id));

REVOKE ALL ON public.page_visibility_checks FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.page_visibility_checks TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.page_visibility_checks TO service_role;

-- The editor asks for a check (again). SECURITY INVOKER: the policies above decide who may.
-- p_request_id is chosen by the editor and written into the prompt before it is sent.
CREATE OR REPLACE FUNCTION public.request_page_visibility_check(p_page_id uuid, p_site text, p_prompt text, p_request_id uuid)
RETURNS timestamptz
LANGUAGE sql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  INSERT INTO public.page_visibility_checks AS c (page_id, site, prompt, requested_at, requested_by, request_id)
  VALUES (p_page_id, p_site, p_prompt, clock_timestamp(), auth.uid(), p_request_id)
  ON CONFLICT (page_id) DO UPDATE
    SET site = excluded.site,
        prompt = excluded.prompt,
        requested_at = clock_timestamp(),
        requested_by = auth.uid(),
        request_id = excluded.request_id
  RETURNING c.requested_at;
$$;

REVOKE ALL ON FUNCTION public.request_page_visibility_check(uuid, text, text, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.request_page_visibility_check(uuid, text, text, uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.request_page_visibility_check(uuid, text, text, uuid) TO authenticated, service_role;

-- The connector stores the answer, for the person who asked for the check and for that very
-- request. A page with no requested check, a check another person asked for, an answer to an
-- earlier request, and a page the caller cannot edit (row-level security hides its row) fail
-- the same way: nothing to answer.
CREATE OR REPLACE FUNCTION public.answer_page_visibility_check(p_page_id uuid, p_request_id uuid, p_report jsonb)
RETURNS timestamptz
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  answered timestamptz;
BEGIN
  IF p_report IS NULL THEN
    RAISE EXCEPTION 'A visibility answer cannot be empty' USING ERRCODE = '22004';
  END IF;
  UPDATE public.page_visibility_checks
     SET report = p_report, answered_at = clock_timestamp()
   WHERE page_id = p_page_id AND requested_by = auth.uid() AND request_id = p_request_id
  RETURNING answered_at INTO answered;
  IF answered IS NULL THEN
    RAISE EXCEPTION 'No visibility check was requested for this page' USING ERRCODE = 'P0002';
  END IF;
  RETURN answered;
END;
$$;

REVOKE ALL ON FUNCTION public.answer_page_visibility_check(uuid, uuid, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.answer_page_visibility_check(uuid, uuid, jsonb) FROM anon;
GRANT EXECUTE ON FUNCTION public.answer_page_visibility_check(uuid, uuid, jsonb) TO authenticated, service_role;

COMMIT;
