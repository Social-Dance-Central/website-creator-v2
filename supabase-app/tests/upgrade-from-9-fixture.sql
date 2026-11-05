-- A festival project at schema 9 (migrations 0001–0009 only), before the schema-10
-- upgrade: announcements have no type. One published (already sent) and one
-- scheduled announcement exist, and an organizer. scripts/test-db-security.sh then
-- runs the full setup.sql and upgrade-from-9.sql.
DO $$
BEGIN
  IF (SELECT max(version) FROM public.app_schema_version) IS DISTINCT FROM 9 THEN
    RAISE EXCEPTION 'upgrade fixture expects a schema-9 project';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'announcements' AND column_name = 'kind') THEN
    RAISE EXCEPTION 'fixture: a schema-9 project has no announcement kind';
  END IF;
END;
$$;
INSERT INTO auth.users (id, email, email_confirmed_at, is_anonymous) VALUES
  ('e9000000-0000-4000-8000-000000000001', 'org@fest.test', now(), false);
INSERT INTO public.app_organizers (email) VALUES ('org@fest.test');
SET ROLE service_role;
INSERT INTO public.announcements (id, title, body, publish_at, sent_at) VALUES
  ('e9100000-0000-4000-8000-000000000001', 'Doors open', 'First floor', now() - interval '1 hour', now() - interval '59 minutes'),
  ('e9100000-0000-4000-8000-000000000002', 'Afterparty', NULL, now() + interval '1 day', NULL);
RESET ROLE;
