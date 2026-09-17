-- Make the operator-only rollback primitive fail loudly when there is no active
-- collaboration authority to deactivate. A silent NULL can otherwise be
-- mistaken for a successful drain/rollback.
BEGIN;

CREATE OR REPLACE FUNCTION public.deactivate_page_collaboration(p_page_id uuid)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  next_epoch bigint;
BEGIN
  UPDATE public.page_ydoc
  SET active = false,
      authority_epoch = authority_epoch + 1,
      updated_at = now()
  WHERE page_id = p_page_id AND active
  RETURNING authority_epoch INTO next_epoch;

  IF next_epoch IS NULL THEN
    RAISE EXCEPTION 'No active collaboration document found for page %', p_page_id
      USING ERRCODE = 'P0002';
  END IF;
  RETURN next_epoch;
END;
$$;

REVOKE ALL ON FUNCTION public.deactivate_page_collaboration(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.deactivate_page_collaboration(uuid)
  TO service_role;

COMMIT;
