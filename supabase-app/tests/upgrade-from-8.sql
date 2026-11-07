-- After upgrade-from-8-fixture.sql and the full setup.sql: upgrading a live
-- schema-8 festival project to the current schema (9: push delivery correctness; 11: accounts).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.app_schema_version WHERE version = 9) THEN
    RAISE EXCEPTION 'upgrade did not record schema 9';
  END IF;
  -- Existing subscriptions, bookmarks and sent reminders are kept; their push key is unknown.
  IF (SELECT count(*) FROM public.push_subscriptions WHERE endpoint LIKE '%before-9-%' AND push_public_key IS NULL) <> 3
     OR (SELECT count(*) FROM public.bookmarks) <> 3 OR (SELECT count(*) FROM public.reminders_sent) <> 1 THEN
    RAISE EXCEPTION 'upgrade lost subscriptions, bookmarks or reminder bookkeeping, or invented a push key';
  END IF;
  -- The old overloads are replaced, not kept beside the new ones (PostgREST could not choose).
  IF to_regprocedure('public.register_push_subscription(text,text,text,text)') IS NOT NULL
     OR to_regprocedure('public.claim_session_reminders(text[])') IS NOT NULL THEN
    RAISE EXCEPTION 'pre-schema-9 overloads survived the upgrade';
  END IF;
  -- Grants: attendees register, only the app server claims and releases.
  IF has_function_privilege('anon', 'public.register_push_subscription(text,text,text,text,text)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.register_push_subscription(text,text,text,text,text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.claim_session_reminders(text[],integer)', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.claim_session_reminders(text[],integer)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.release_session_reminders(uuid[],text[])', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.release_session_reminders(uuid[],text[])', 'EXECUTE')
     OR NOT has_table_privilege('service_role', 'public.push_subscriptions', 'SELECT,INSERT,UPDATE,DELETE')
     OR NOT has_table_privilege('authenticated', 'public.push_subscriptions', 'SELECT,INSERT,UPDATE,DELETE')
     OR has_table_privilege('anon', 'public.push_subscriptions', 'SELECT,INSERT,UPDATE,DELETE') THEN
    RAISE EXCEPTION 'schema 9 grants are wrong after the upgrade';
  END IF;
  -- The organizer check is still schema 8's.
  IF pg_get_functiondef(coalesce(to_regprocedure('public.app_organizer_role()'), 'public.is_app_organizer()'::regprocedure)) NOT LIKE '%amr%' THEN
    RAISE EXCEPTION 'the upgrade brought back the pre-schema-8 organizer check';
  END IF;
END;
$$;

-- An attendee's app re-registers on its next open (still the 4 named arguments of an app
-- published before schema 9, then with the key): the row is kept and gains its key.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'e8000000-0000-4000-8000-000000000002', false),
       set_config('request.jwt.claims', '{"sub":"e8000000-0000-4000-8000-000000000002","is_anonymous":true,"amr":[{"method":"anonymous","timestamp":1}]}', false);
SELECT public.register_push_subscription(p_endpoint => 'https://web.push.apple.com/before-9-b', p_p256dh => 'p', p_auth => 'x', p_user_agent => 'old app');
SELECT public.register_push_subscription(p_endpoint => 'https://web.push.apple.com/before-9-b', p_p256dh => 'p', p_auth => 'x', p_user_agent => 'new app', p_push_public_key => 'B' || repeat('A', 86));
RESET ROLE;
DO $$
BEGIN
  IF (SELECT push_public_key FROM public.push_subscriptions WHERE endpoint = 'https://web.push.apple.com/before-9-b') IS DISTINCT FROM 'B' || repeat('A', 86)
     OR (SELECT count(*) FROM public.push_subscriptions) <> 3 THEN
    RAISE EXCEPTION 're-registering after the upgrade should record the key on the same row';
  END IF;
END;
$$;

-- The app server claims in chunks on upgraded data, skips what was sent before the
-- upgrade, and can give back what reached no one.
SET ROLE service_role;
SELECT set_config('test.claim1', (SELECT string_agg(user_id::text, ',') FROM public.claim_session_reminders(ARRAY['sec-8/s-1'], 1)), false);
SELECT set_config('test.claim2', (SELECT string_agg(user_id::text, ',') FROM public.claim_session_reminders(ARRAY['sec-8/s-1'], 1)), false);
SELECT set_config('test.claim3', coalesce((SELECT string_agg(user_id::text, ',') FROM public.claim_session_reminders(ARRAY['sec-8/s-1'], 1)), ''), false);
SELECT set_config('test.released', public.release_session_reminders(ARRAY['e8000000-0000-4000-8000-000000000003']::uuid[], ARRAY['sec-8/s-1'])::text, false);
DO $$
BEGIN
  IF current_setting('test.claim1') <> 'e8000000-0000-4000-8000-000000000002'
     OR current_setting('test.claim2') <> 'e8000000-0000-4000-8000-000000000003'
     OR current_setting('test.claim3') <> '' THEN
    RAISE EXCEPTION 'chunked claim on upgraded data should return the two unsent reminders one by one (got %, %, %)',
      current_setting('test.claim1'), current_setting('test.claim2'), current_setting('test.claim3');
  END IF;
  IF current_setting('test.released') <> '1' OR (SELECT count(*) FROM public.reminders_sent) <> 2 THEN
    RAISE EXCEPTION 'release on upgraded data should give back exactly one reminder (released %, % left)',
      current_setting('test.released'), (SELECT count(*) FROM public.reminders_sent);
  END IF;
END;
$$;
RESET ROLE;
SELECT 'app schema upgrade (8 → 9) tests passed';
