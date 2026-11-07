-- After upgrade-from-11-fixture.sql and the full setup.sql: upgrading a live
-- schema-11 festival project to schema 12 (attendee rows refuse password sessions,
-- bounded push keys).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.app_schema_version WHERE version = 12) THEN
    RAISE EXCEPTION 'upgrade did not record schema 12';
  END IF;
  -- Every row is kept, including the one whose push key is longer than the new bound (NOT VALID).
  IF (SELECT count(*) FROM public.bookmarks) <> 2 OR (SELECT count(*) FROM public.push_subscriptions) <> 2
     OR NOT EXISTS (SELECT 1 FROM public.push_subscriptions WHERE endpoint = 'https://fcm.googleapis.com/fcm/send/oversized-key') THEN
    RAISE EXCEPTION 'upgrade lost bookmarks or subscriptions';
  END IF;
  IF (SELECT convalidated FROM pg_constraint WHERE conname = 'push_subscriptions_key_lengths') IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'the key bound must be added NOT VALID';
  END IF;
  IF has_function_privilege('anon', 'public.is_trusted_attendee_session()', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.is_trusted_attendee_session()', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.is_trusted_attendee_session()', 'EXECUTE')
     OR has_function_privilege('anon', 'public.register_push_subscription(text,text,text,text,text)', 'EXECUTE')
     OR NOT has_table_privilege('service_role', 'public.push_subscriptions', 'SELECT,INSERT,UPDATE,DELETE')
     OR NOT has_table_privilege('service_role', 'public.bookmarks', 'SELECT,INSERT,UPDATE,DELETE')
     OR has_table_privilege('anon', 'public.bookmarks', 'SELECT,INSERT,UPDATE,DELETE')
     OR has_table_privilege('anon', 'public.push_subscriptions', 'SELECT,INSERT,UPDATE,DELETE') THEN
    RAISE EXCEPTION 'schema 12 grants are wrong after the upgrade';
  END IF;
  IF pg_get_functiondef(coalesce(to_regprocedure('public.app_organizer_role()'), 'public.is_app_organizer()'::regprocedure)) NOT LIKE '%amr%' THEN
    RAISE EXCEPTION 'the upgrade brought back the pre-schema-8 organizer check';
  END IF;
END;
$$;

SET ROLE authenticated;
-- The password session of the account now sees and changes nothing.
SELECT set_config('request.jwt.claim.sub', 'eb000000-0000-4000-8000-000000000001', false),
       set_config('request.jwt.claims', '{"sub":"eb000000-0000-4000-8000-000000000001","is_anonymous":false,"amr":[{"method":"password","timestamp":1}]}', false);
DO $$
BEGIN
  IF (SELECT count(*) FROM public.bookmarks) <> 0 OR (SELECT count(*) FROM public.push_subscriptions) <> 0 THEN
    RAISE EXCEPTION 'after the upgrade a password session still reads the account''s rows';
  END IF;
  DELETE FROM public.bookmarks;
  DELETE FROM public.push_subscriptions;
  BEGIN
    PERFORM public.register_push_subscription('https://fcm.googleapis.com/fcm/send/attacker', 'p', 'x', null, null);
    RAISE EXCEPTION 'a password session registered a device';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$$;
-- The account's code session and the anonymous attendee keep their rows.
SELECT set_config('request.jwt.claims', '{"sub":"eb000000-0000-4000-8000-000000000001","is_anonymous":false,"amr":[{"method":"otp","timestamp":1}]}', false);
DO $$
BEGIN
  IF (SELECT count(*) FROM public.bookmarks) <> 1 OR (SELECT count(*) FROM public.push_subscriptions) <> 1 THEN
    RAISE EXCEPTION 'after the upgrade the code session lost the account''s rows';
  END IF;
END;
$$;
SELECT public.register_push_subscription('https://fcm.googleapis.com/fcm/send/account-laptop', 'p', 'x', 'laptop', null);
SELECT set_config('request.jwt.claim.sub', 'eb000000-0000-4000-8000-000000000002', false),
       set_config('request.jwt.claims', '{"sub":"eb000000-0000-4000-8000-000000000002","is_anonymous":true,"amr":[{"method":"anonymous","timestamp":1}]}', false);
DO $$
BEGIN
  IF (SELECT count(*) FROM public.bookmarks) <> 1 OR (SELECT count(*) FROM public.push_subscriptions) <> 1 THEN
    RAISE EXCEPTION 'after the upgrade the anonymous attendee lost their rows';
  END IF;
  -- A NEW oversized key is refused; the stored one is left alone.
  BEGIN
    PERFORM public.register_push_subscription('https://fcm.googleapis.com/fcm/send/new-oversized', repeat('p', 150), 'x', null, null);
    RAISE EXCEPTION 'an oversized push key was accepted after the upgrade';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
END;
$$;
RESET ROLE;
DO $$
BEGIN
  IF (SELECT count(*) FROM public.push_subscriptions WHERE user_id = 'eb000000-0000-4000-8000-000000000001') <> 2
     OR (SELECT count(*) FROM public.bookmarks WHERE user_id = 'eb000000-0000-4000-8000-000000000001') <> 1 THEN
    RAISE EXCEPTION 'the password session changed the account''s rows, or the code session could not add a device';
  END IF;
END;
$$;
SELECT 'app schema upgrade (11 → 12) tests passed';
