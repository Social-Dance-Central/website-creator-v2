-- Fence collaboration writes by Y.Doc schema as well as authority epoch.
--
-- The first collaboration implementation let the service role update
-- page_ydoc directly. During a rolling deploy, an older server could therefore
-- overwrite a document after a newer server had migrated it. Move every write
-- behind SECURITY DEFINER RPCs, record the schema beside the opaque bytes, and
-- revoke direct service-role writes so an old binary fails closed.
BEGIN;

ALTER TABLE public.page_ydoc
  ADD COLUMN schema_version integer NOT NULL DEFAULT 5,
  ADD CONSTRAINT page_ydoc_schema_version_positive CHECK (schema_version > 0);

-- Replace the four-argument activation entrypoint. Keeping it executable would
-- let an older server activate a schema it cannot identify.
DROP FUNCTION public.activate_page_collaboration(uuid, bytea, bigint, bigint);

CREATE FUNCTION public.activate_page_collaboration(
  p_page_id uuid,
  p_ydoc bytea,
  p_expected_page_version bigint,
  p_expected_authority_epoch bigint,
  p_schema_version integer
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
  IF p_schema_version < 1 THEN
    RAISE EXCEPTION 'Invalid collaboration schema version' USING ERRCODE = '22023';
  END IF;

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
  INSERT INTO public.page_ydoc(page_id, ydoc, active, authority_epoch, schema_version)
  VALUES (p_page_id, p_ydoc, true, next_epoch, p_schema_version)
  ON CONFLICT (page_id) DO UPDATE
    SET ydoc = EXCLUDED.ydoc,
        active = true,
        authority_epoch = EXCLUDED.authority_epoch,
        schema_version = EXCLUDED.schema_version,
        updated_at = now();

  RETURN next_epoch;
END;
$$;

-- Persist only within the exact authority generation and schema lineage. The
-- row lock implicit in UPDATE makes this atomic with schema migration.
CREATE FUNCTION public.persist_page_ydoc(
  p_page_id uuid,
  p_ydoc bytea,
  p_expected_authority_epoch bigint,
  p_schema_version integer
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  wrote boolean;
BEGIN
  UPDATE public.page_ydoc
  SET ydoc = p_ydoc,
      updated_at = now()
  WHERE page_id = p_page_id
    AND active
    AND authority_epoch = p_expected_authority_epoch
    AND schema_version = p_schema_version
  RETURNING true INTO wrote;
  RETURN COALESCE(wrote, false);
END;
$$;

-- Compare the complete source state, not just its epoch: ordinary persists do
-- not advance the epoch, so epoch-only CAS can overwrite a newer same-epoch
-- snapshot. A failed comparison tells the caller to re-read and retry.
CREATE FUNCTION public.migrate_page_ydoc_schema(
  p_page_id uuid,
  p_expected_ydoc bytea,
  p_expected_authority_epoch bigint,
  p_expected_schema_version integer,
  p_migrated_ydoc bytea,
  p_next_authority_epoch bigint,
  p_next_schema_version integer
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  wrote boolean;
BEGIN
  IF p_next_authority_epoch IS DISTINCT FROM p_expected_authority_epoch + 1
     OR p_next_schema_version <= p_expected_schema_version THEN
    RAISE EXCEPTION 'Invalid collaboration schema migration'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.page_ydoc
  SET ydoc = p_migrated_ydoc,
      authority_epoch = p_next_authority_epoch,
      schema_version = p_next_schema_version,
      updated_at = now()
  WHERE page_id = p_page_id
    AND active
    AND authority_epoch = p_expected_authority_epoch
    AND schema_version = p_expected_schema_version
    AND ydoc = p_expected_ydoc
  RETURNING true INTO wrote;
  RETURN COALESCE(wrote, false);
END;
$$;

REVOKE ALL ON FUNCTION public.activate_page_collaboration(uuid, bytea, bigint, bigint, integer)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.persist_page_ydoc(uuid, bytea, bigint, integer)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.migrate_page_ydoc_schema(
  uuid, bytea, bigint, integer, bytea, bigint, integer
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.activate_page_collaboration(uuid, bytea, bigint, bigint, integer)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.persist_page_ydoc(uuid, bytea, bigint, integer)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.migrate_page_ydoc_schema(
  uuid, bytea, bigint, integer, bytea, bigint, integer
) TO service_role;

-- Old binaries use direct INSERT/UPDATE. Removing those grants is the actual
-- mixed-version fence: they may keep reading or serving an already loaded room,
-- but cannot downgrade durable state after this migration lands.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.page_ydoc FROM service_role;
GRANT SELECT ON public.page_ydoc TO service_role;

COMMIT;
