-- A festival project at schema 7 (migrations 0001–0007 only), before the schema-8
-- upgrade: any confirmed, listed, non-anonymous user was an organizer, however the
-- session was established. scripts/test-db-security.sh then runs the full
-- setup.sql and upgrade-from-7.sql.
DO $$
BEGIN
  IF (SELECT max(version) FROM public.app_schema_version) IS DISTINCT FROM 7 THEN
    RAISE EXCEPTION 'upgrade fixture expects a schema-7 project';
  END IF;
END;
$$;
INSERT INTO auth.users (id, email, email_confirmed_at, is_anonymous) VALUES
  ('e1000000-0000-4000-8000-000000000001', 'org@fest.test', now(), false);
INSERT INTO public.app_organizers (email) VALUES ('org@fest.test');
INSERT INTO public.attendees (id, name) VALUES ('e2000000-0000-4000-8000-000000000001', 'Ana Dancer');

-- On schema 7 a PASSWORD session for the organizer's address is an organizer:
-- the hole schema 8 closes.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'e1000000-0000-4000-8000-000000000001', false),
       set_config('request.jwt.claims', '{"sub":"e1000000-0000-4000-8000-000000000001","is_anonymous":false,"amr":[{"method":"password","timestamp":1}]}', false);
DO $$
BEGIN
  IF NOT public.is_app_organizer() OR (SELECT count(*) FROM public.attendees) <> 1 THEN
    RAISE EXCEPTION 'fixture: schema 7 should still treat a password session as an organizer';
  END IF;
END;
$$;
RESET ROLE;
