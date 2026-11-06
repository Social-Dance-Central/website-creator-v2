-- After upgrade-from-10-fixture.sql and the full setup.sql: upgrading a live
-- schema-10 festival project to the current schema (11: attendee accounts; 12:
-- attendee rows refuse password sessions).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.app_schema_version WHERE version = 11)
     OR NOT EXISTS (SELECT 1 FROM public.app_schema_version WHERE version = 12) THEN
    RAISE EXCEPTION 'upgrade did not record schemas 11 and 12';
  END IF;
  IF (SELECT count(*) FROM public.push_subscriptions) <> 10 OR (SELECT count(*) FROM public.bookmarks) <> 2 THEN
    RAISE EXCEPTION 'upgrade lost subscriptions or bookmarks';
  END IF;
  IF NOT has_function_privilege('authenticated', 'public.register_push_subscription(text,text,text,text,text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.register_push_subscription(text,text,text,text,text)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.is_trusted_attendee_session()', 'EXECUTE') THEN
    RAISE EXCEPTION 'schema 11/12 grants are wrong after the upgrade';
  END IF;
END;
$$;

-- The anonymous attendee (a trusted session) at the old cap adds an 11th device: the least
-- recently seen one makes room (schema 11), and their bookmarks stay theirs.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'ea000000-0000-4000-8000-000000000001', false),
       set_config('request.jwt.claims', '{"sub":"ea000000-0000-4000-8000-000000000001","is_anonymous":true,"amr":[{"method":"anonymous","timestamp":1}]}', false);
SELECT public.register_push_subscription('https://fcm.googleapis.com/fcm/send/after-11', 'p', 'x', 'ua', null);
DO $$
BEGIN
  IF (SELECT count(*) FROM public.push_subscriptions) <> 10
     OR EXISTS (SELECT 1 FROM public.push_subscriptions WHERE endpoint = 'https://fcm.googleapis.com/fcm/send/before-11-10')
     OR NOT EXISTS (SELECT 1 FROM public.push_subscriptions WHERE endpoint = 'https://fcm.googleapis.com/fcm/send/after-11')
     OR (SELECT count(*) FROM public.bookmarks) <> 2 THEN
    RAISE EXCEPTION 'after the upgrade a new device did not evict the least recently seen one';
  END IF;
END;
$$;
RESET ROLE;
SELECT 'app schema upgrade (10 → current) tests passed';
