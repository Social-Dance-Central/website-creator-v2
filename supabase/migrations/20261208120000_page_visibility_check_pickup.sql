-- Search & AI visibility checks: record when Claude picks a check up.
--
-- "Send to Claude" only stores a check; Claude acts when the person asks it in a chat. Without
-- this column the editor cannot tell "nobody has asked Claude yet" from "Claude is running the
-- searches", and the panel just says it is waiting. The connector stamps picked_up_at when
-- get_visibility_check hands the check's instructions to the person's Claude; asking again
-- clears it, because the new request has not been picked up yet.
--
-- Same authorization as 20261207150000: SECURITY INVOKER, and only the person who asked for
-- the check, for that very request, can stamp it.
BEGIN;

ALTER TABLE public.page_visibility_checks
  ADD COLUMN picked_up_at timestamptz;

-- As in 20261207150000, plus clearing picked_up_at on every new request.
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
        request_id = excluded.request_id,
        picked_up_at = NULL
  RETURNING c.requested_at;
$$;

-- The connector: Claude has just been handed this request's instructions. Returns whether a
-- row was stamped; a request that is not the caller's (or no longer current) stamps nothing.
CREATE OR REPLACE FUNCTION public.pick_up_page_visibility_check(p_page_id uuid, p_request_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
  UPDATE public.page_visibility_checks
     SET picked_up_at = clock_timestamp()
   WHERE page_id = p_page_id AND requested_by = auth.uid() AND request_id = p_request_id;
  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.pick_up_page_visibility_check(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.pick_up_page_visibility_check(uuid, uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.pick_up_page_visibility_check(uuid, uuid) TO authenticated, service_role;

COMMIT;
