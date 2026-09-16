-- Atomically fence legacy writers while a normalized page becomes collaboration
-- authoritative. Both paths lock pages_v2 first, so neither can pass an
-- authority check using a state that changes before its write commits.
BEGIN;

CREATE OR REPLACE FUNCTION public.save_full_page_v2(
  p_page_id uuid,
  p_page jsonb,
  p_settings jsonb,
  p_sections jsonb,
  p_translations jsonb,
  p_expected_version bigint,
  p_deletions jsonb DEFAULT '{}'::jsonb
)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  -- Shared serialization lock with activate_page_collaboration. The legacy
  -- implementation locks this same row later; PostgreSQL row locks are
  -- re-entrant within the transaction.
  PERFORM 1 FROM public.pages_v2 WHERE id = p_page_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.page_ydoc
    WHERE page_id = p_page_id AND active
  ) THEN
    RAISE EXCEPTION 'This page is collaboration-authoritative; reload in the current editor'
      USING ERRCODE = '55000';
  END IF;

  RETURN public.save_full_page_v2_legacy_writer(
    p_page_id,
    p_page,
    p_settings,
    p_sections,
    p_translations,
    p_expected_version,
    p_deletions
  );
END;
$$;

REVOKE ALL ON FUNCTION public.save_full_page_v2(
  uuid, jsonb, jsonb, jsonb, jsonb, bigint, jsonb
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_full_page_v2(
  uuid, jsonb, jsonb, jsonb, jsonb, bigint, jsonb
) TO authenticated;

CREATE OR REPLACE FUNCTION public.activate_page_collaboration(
  p_page_id uuid,
  p_ydoc bytea,
  p_expected_page_version bigint,
  p_expected_authority_epoch bigint
)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  current_page_version bigint;
  current_active boolean;
  current_epoch bigint;
  next_epoch bigint;
BEGIN
  SELECT version INTO current_page_version
  FROM public.pages_v2
  WHERE id = p_page_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Page not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT active, authority_epoch
    INTO current_active, current_epoch
  FROM public.page_ydoc
  WHERE page_id = p_page_id
  FOR UPDATE;

  -- A concurrent first opener already established authority. Never replace its
  -- CRDT lineage; the caller re-reads and joins that document.
  IF FOUND AND current_active THEN
    RETURN current_epoch;
  END IF;

  IF current_page_version IS DISTINCT FROM p_expected_page_version THEN
    RAISE EXCEPTION 'Page changed while collaboration was activating'
      USING ERRCODE = '40001';
  END IF;

  IF current_epoch IS NOT NULL
     AND current_epoch IS DISTINCT FROM p_expected_authority_epoch THEN
    RAISE EXCEPTION 'Collaboration authority changed while activating'
      USING ERRCODE = '40001';
  END IF;

  next_epoch := COALESCE(current_epoch + 1, 1);
  INSERT INTO public.page_ydoc(page_id, ydoc, active, authority_epoch)
  VALUES (p_page_id, p_ydoc, true, next_epoch)
  ON CONFLICT (page_id) DO UPDATE
    SET ydoc = EXCLUDED.ydoc,
        active = true,
        authority_epoch = EXCLUDED.authority_epoch,
        updated_at = now();

  RETURN next_epoch;
END;
$$;

REVOKE ALL ON FUNCTION public.activate_page_collaboration(uuid, bytea, bigint, bigint)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.activate_page_collaboration(uuid, bytea, bigint, bigint)
  TO service_role;

COMMIT;
