-- Prevent a recovered browser draft from silently overwriting a repository
-- target saved by another administrator after that draft was created.
BEGIN;

DROP FUNCTION IF EXISTS public.set_page_github_repo_name(uuid, text);

CREATE FUNCTION public.set_page_github_repo_name(
  p_page_id uuid,
  p_repo_name text,
  p_expected_repo_name text
)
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
  WHERE id = p_page_id
    AND github_repo_name IS NOT DISTINCT FROM NULLIF(btrim(p_expected_repo_name), '');

  IF FOUND THEN
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM public.pages_v2 WHERE id = p_page_id) THEN
    RAISE EXCEPTION 'GitHub repository setting changed by another administrator'
      USING ERRCODE = '40001';
  END IF;
  RAISE EXCEPTION 'Page not found' USING ERRCODE = 'P0002';
END;
$$;

REVOKE ALL ON FUNCTION public.set_page_github_repo_name(uuid, text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_page_github_repo_name(uuid, text, text)
  TO authenticated;

COMMIT;
