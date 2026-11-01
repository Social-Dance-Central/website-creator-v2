-- After upgrade-from-5-fixture.sql and the full setup.sql: what upgrading a live
-- schema-5 festival project to schema 6 does to its existing rows.
DO $$
BEGIN
  IF (SELECT max(version) FROM public.app_schema_version) IS DISTINCT FROM 6 THEN
    RAISE EXCEPTION 'upgrade did not record schema 6';
  END IF;
  -- The one-time backfill: every existing profile is private after the upgrade.
  IF EXISTS (SELECT 1 FROM public.attendees WHERE profile_public) THEN
    RAISE EXCEPTION 'upgrade left a public profile (backfill to private did not run)';
  END IF;
  IF (SELECT count(*) FROM public.attendees) <> 2 THEN
    RAISE EXCEPTION 'upgrade lost attendees';
  END IF;
  -- The new checks are NOT VALID: legacy rows do not abort the upgrade, and stay
  -- until the app server drops the endpoint (it never sends to it).
  IF NOT EXISTS (SELECT 1 FROM public.push_subscriptions WHERE endpoint = 'https://push.example/legacy') THEN
    RAISE EXCEPTION 'upgrade removed a legacy subscription row';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.announcements WHERE url = '/\evil.test/p') THEN
    RAISE EXCEPTION 'upgrade removed a legacy announcement';
  END IF;
  -- …but they are enforced from now on.
  BEGIN
    INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth)
      VALUES ('d0000000-0000-4000-8000-000000000001', 'https://push.example/new', 'p', 'x');
    RAISE EXCEPTION 'non-push-service endpoint accepted after the upgrade';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
END;
$$;
SELECT 'app schema upgrade (5 → 6) tests passed';
