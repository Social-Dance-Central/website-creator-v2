-- Make the page writer authority explicit and prevent legacy/authenticated
-- saves from racing an authoritative collaboration document.
BEGIN;

ALTER TABLE public.page_ydoc
  ADD COLUMN active boolean NOT NULL DEFAULT true,
  ADD COLUMN authority_epoch bigint NOT NULL DEFAULT 1,
  ADD CONSTRAINT page_ydoc_authority_epoch_positive CHECK (authority_epoch > 0);

-- Preserve the latest legacy implementation behind a non-client-callable name,
-- then put an authority guard in front of its public signature.
ALTER FUNCTION public.save_full_page_v2(uuid, jsonb, jsonb, jsonb, jsonb, bigint, jsonb)
  RENAME TO save_full_page_v2_legacy_writer;
REVOKE ALL ON FUNCTION public.save_full_page_v2_legacy_writer(
  uuid, jsonb, jsonb, jsonb, jsonb, bigint, jsonb
) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.save_full_page_v2(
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

-- Rollback primitive. Operators must stop/drain the collab service and flush
-- projection first; deactivation then lets normalized rows become authoritative.
-- A later collab open rehydrates from those rows and increments authority_epoch,
-- so a stale process cannot persist its previous document afterward.
CREATE FUNCTION public.deactivate_page_collaboration(p_page_id uuid)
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
  RETURN next_epoch;
END;
$$;
REVOKE ALL ON FUNCTION public.deactivate_page_collaboration(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.deactivate_page_collaboration(uuid)
  TO service_role;

-- Protected fields do not flow through the service-role projection because it
-- has no user identity. Admin clients persist the repository through this
-- narrowly-scoped authenticated RPC instead.
CREATE FUNCTION public.set_page_github_repo_name(p_page_id uuid, p_repo_name text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only administrators can modify GitHub repository settings'
      USING ERRCODE = '42501';
  END IF;
  UPDATE public.pages_v2
  SET github_repo_name = NULLIF(btrim(p_repo_name), ''), updated_at = now()
  WHERE id = p_page_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Page not found' USING ERRCODE = 'P0002';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.set_page_github_repo_name(uuid, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_page_github_repo_name(uuid, text)
  TO authenticated;

COMMIT;
