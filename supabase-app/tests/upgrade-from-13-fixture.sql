-- A festival project at schema 13 (migrations 0001–0013 only), before one identity per
-- person: an organizer, attendees entered at the desk with the legacy ticket_id column,
-- one wearing a wristband. scripts/test-db-security.sh then runs the full setup.sql
-- (twice) and upgrade-from-13.sql.
DO $$
BEGIN
  IF (SELECT max(version) FROM public.app_schema_version) IS DISTINCT FROM 13 THEN
    RAISE EXCEPTION 'upgrade fixture expects a schema-13 project';
  END IF;
  IF to_regclass('public.tickets') IS NOT NULL THEN
    RAISE EXCEPTION 'fixture: a schema-13 project has no tickets table';
  END IF;
END;
$$;
INSERT INTO auth.users (id, email, email_confirmed_at, is_anonymous) VALUES
  ('ed000000-0000-4000-8000-000000000001', 'org@fest.test', now(), false),
  ('ed000000-0000-4000-8000-000000000002', 'lia@fest.test', now(), false);
INSERT INTO public.app_organizers (email) VALUES ('org@fest.test');
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'ed000000-0000-4000-8000-000000000001', false),
       set_config('request.jwt.claims', '{"sub":"ed000000-0000-4000-8000-000000000001","email":"org@fest.test","is_anonymous":false,"amr":[{"method":"otp","timestamp":1}]}', false);
INSERT INTO public.attendees (id, name, email, ticket_id, wristband_id) VALUES
  ('ee000000-0000-4000-8000-000000000001', 'Lia Legacy', 'lia@fest.test', 'TT-77', '7K3M9QX2'),
  ('ee000000-0000-4000-8000-000000000002', 'Nico NoTicket', NULL, NULL, NULL);
RESET ROLE;
-- A known attach time (the trigger owns the column, so set it with triggers off).
SET session_replication_role = replica;
UPDATE public.attendees SET wristband_attached_at = '2026-11-27T19:00:00Z' WHERE id = 'ee000000-0000-4000-8000-000000000001';
SET session_replication_role = origin;
