-- A festival project at schema 14 (migrations 0001–0014 only), before pass kinds: an
-- organizer, a ticket list imported with schema 14's five-argument import_tickets(), and
-- a generated wristband batch. scripts/test-db-security.sh then runs the full setup.sql
-- and upgrade-from-14.sql.
DO $$
BEGIN
  IF (SELECT max(version) FROM public.app_schema_version) IS DISTINCT FROM 14 THEN
    RAISE EXCEPTION 'upgrade fixture expects a schema-14 project';
  END IF;
END;
$$;
INSERT INTO auth.users (id, email, email_confirmed_at, is_anonymous) VALUES
  ('fd000000-0000-4000-8000-000000000001', 'org@fest.test', now(), false);
INSERT INTO public.app_organizers (email) VALUES ('org@fest.test');
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'fd000000-0000-4000-8000-000000000001', false),
       set_config('request.jwt.claims', '{"sub":"fd000000-0000-4000-8000-000000000001","email":"org@fest.test","is_anonymous":false,"amr":[{"method":"otp","timestamp":1}]}', false);
SELECT public.import_tickets('tickettailor', '[{"external_id": "TT-1", "holder_name": "Lia Legacy", "holder_email": "lia@fest.test", "ticket_type": "Full Pass"}]'::jsonb);
INSERT INTO public.wristband_codes (id, batch, base_url) VALUES ('7K3M9QX2', 'Batch 1', 'https://social.fest.test');
RESET ROLE;
