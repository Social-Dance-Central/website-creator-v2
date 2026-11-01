-- A festival project at schema 5 (migrations 0001–0005 only), before the schema-6
-- upgrade: profiles defaulted to public, endpoints and links were barely checked.
-- scripts/test-db-security.sh then runs the full setup.sql and upgrade-from-5.sql.
DO $$
BEGIN
  IF (SELECT max(version) FROM public.app_schema_version) IS DISTINCT FROM 5 THEN
    RAISE EXCEPTION 'upgrade fixture expects a schema-5 project';
  END IF;
END;
$$;
INSERT INTO auth.users (id, email, email_confirmed_at, is_anonymous) VALUES
  ('d0000000-0000-4000-8000-000000000001', NULL, NULL, true);
INSERT INTO public.attendees (id, name, wristband_id) VALUES
  ('e0000000-0000-4000-8000-000000000001', 'Legacy Public', '7K3M9QX2'),
  ('e0000000-0000-4000-8000-000000000002', 'Legacy Private', 'ABCDEFG0');
UPDATE public.attendees SET profile_public = false WHERE id = 'e0000000-0000-4000-8000-000000000002';
INSERT INTO public.push_subscriptions (id, user_id, endpoint, p256dh, auth) VALUES
  ('f0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000001', 'https://push.example/legacy', 'p', 'x');
INSERT INTO public.announcements (id, title, url) VALUES
  ('f1000000-0000-4000-8000-000000000001', 'Legacy link', '/\evil.test/p');
