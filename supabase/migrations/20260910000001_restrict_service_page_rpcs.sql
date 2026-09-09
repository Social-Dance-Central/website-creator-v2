-- Explicit role grants from Supabase defaults survive revoking PUBLIC alone.
-- The editor's authorized wrapper runs as the function owner and still works.
BEGIN;

REVOKE ALL ON FUNCTION public._build_full_page(uuid)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_full_page_service(uuid)
  FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public._build_full_page(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_full_page_service(uuid) TO service_role;

COMMIT;
