-- After upgrade-from-17-fixture.sql and the full setup.sql (run twice): upgrading a live
-- schema-17 festival project to schema 18 (buyers give their friends' tickets).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.app_schema_version WHERE version = 18) THEN
    RAISE EXCEPTION 'upgrade did not record schema 18';
  END IF;
  IF to_regprocedure('public.my_friend_tickets()') IS NULL OR to_regprocedure('public.set_friend_ticket_email(uuid,text)') IS NULL
     OR has_function_privilege('anon', 'public.set_friend_ticket_email(uuid,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'the friends'' tickets functions are missing or open to anon';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.attendees WHERE name = 'Lia Legacy' AND email = 'buyer@fest.test' AND assigned_email IS NULL) THEN
    RAISE EXCEPTION 'the upgrade changed a person';
  END IF;
END;
$$;
SELECT 'app schema upgrade (17 → 18) tests passed';
