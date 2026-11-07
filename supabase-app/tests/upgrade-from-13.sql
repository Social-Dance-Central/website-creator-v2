-- After upgrade-from-13-fixture.sql and the full setup.sql (run twice): upgrading a live
-- schema-13 festival project to schema 14 (one identity per person).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.app_schema_version WHERE version = 14) THEN
    RAISE EXCEPTION 'upgrade did not record schema 14';
  END IF;
  -- Every person keeps their row and gets a ref; nobody is linked to an account by the upgrade.
  IF (SELECT count(*) FROM public.attendees) <> 2
     OR EXISTS (SELECT 1 FROM public.attendees WHERE ref !~ '^[0-9A-HJKMNP-TV-Z]{7}$' OR kind <> 'manual' OR user_id IS NOT NULL) THEN
    RAISE EXCEPTION 'upgrade changed the people or left one without a ref';
  END IF;
  -- The legacy ticket id became a manual ticket, once (setup ran twice).
  IF (SELECT count(*) FROM public.tickets) <> 1
     OR NOT EXISTS (SELECT 1 FROM public.tickets WHERE source = 'manual' AND external_id = 'TT-77'
                    AND attendee_id = 'ee000000-0000-4000-8000-000000000001' AND match_email = 'lia@fest.test' AND status = 'valid') THEN
    RAISE EXCEPTION 'the legacy ticket id was not copied exactly once';
  END IF;
  -- Wearing a band = checked in, at the time it was attached; the band itself is untouched.
  IF (SELECT checked_in_at FROM public.attendees WHERE id = 'ee000000-0000-4000-8000-000000000001') IS DISTINCT FROM '2026-11-27T19:00:00Z'::timestamptz
     OR (SELECT wristband_id FROM public.attendees WHERE id = 'ee000000-0000-4000-8000-000000000001') IS DISTINCT FROM '7K3M9QX2'
     OR (SELECT checked_in_at FROM public.attendees WHERE id = 'ee000000-0000-4000-8000-000000000002') IS NOT NULL THEN
    RAISE EXCEPTION 'the upgrade got check-in wrong';
  END IF;
  IF pg_get_functiondef('public.attendees_before_write()'::regprocedure) NOT LIKE '%wristband_blocks%' THEN
    RAISE EXCEPTION 'the upgrade kept the pre-schema-14 attendee trigger';
  END IF;
END;
$$;

SET ROLE authenticated;
-- An app published before schema 14 keeps working: it writes attendees directly.
SELECT set_config('request.jwt.claim.sub', 'ed000000-0000-4000-8000-000000000001', false),
       set_config('request.jwt.claims', '{"sub":"ed000000-0000-4000-8000-000000000001","email":"org@fest.test","is_anonymous":false,"amr":[{"method":"otp","timestamp":1}]}', false);
INSERT INTO public.attendees (name, ticket_id) VALUES ('Door Dana', 'CASH-1');
UPDATE public.attendees SET wristband_id = 'ABCDEFG0' WHERE name = 'Nico NoTicket';
SELECT count(*) FROM public.attendees;
-- The account behind the legacy ticket's email is linked on its first open.
SELECT set_config('request.jwt.claim.sub', 'ed000000-0000-4000-8000-000000000002', false),
       set_config('request.jwt.claims', '{"sub":"ed000000-0000-4000-8000-000000000002","is_anonymous":false,"amr":[{"method":"otp","timestamp":1}]}', false);
DO $$
DECLARE
  p jsonb := public.my_festival_pass();
BEGIN
  IF p -> 'pass' ->> 'name' IS DISTINCT FROM 'Lia Legacy' OR p -> 'pass' -> 'tickets' -> 0 ->> 'external_id' IS DISTINCT FROM 'TT-77' THEN
    RAISE EXCEPTION 'the legacy attendee was not linked by email: %', p;
  END IF;
END;
$$;
RESET ROLE;
DO $$
BEGIN
  IF (SELECT ref FROM public.attendees WHERE name = 'Door Dana') !~ '^[0-9A-HJKMNP-TV-Z]{7}$'
     OR (SELECT checked_in_at IS NULL OR wristband_attached_at IS NULL FROM public.attendees WHERE name = 'Nico NoTicket')
     OR NOT EXISTS (SELECT 1 FROM public.wristband_events WHERE wristband_id = 'ABCDEFG0' AND action = 'attach'
                    AND attendee_id = (SELECT id FROM public.attendees WHERE name = 'Nico NoTicket')) THEN
    RAISE EXCEPTION 'legacy writes after the upgrade miss their ref, check-in or band history';
  END IF;
END;
$$;
SELECT 'app schema upgrade (13 → 14) tests passed';
