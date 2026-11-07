-- After upgrade-from-14-fixture.sql and the full setup.sql: upgrading a live schema-14
-- festival project to schema 15 (pass kinds, door-list details).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.app_schema_version WHERE version = 15) THEN
    RAISE EXCEPTION 'upgrade did not record schema 15';
  END IF;
  IF (SELECT count(*) FROM public.tickets) <> 1
     OR (SELECT pass_kind IS NOT NULL OR buyer_name IS NOT NULL FROM public.tickets)
     OR (SELECT team IS NOT NULL OR dance_role IS NOT NULL FROM public.attendees WHERE name = 'Lia Legacy')
     OR (SELECT pass_kind IS NOT NULL FROM public.wristband_codes WHERE id = '7K3M9QX2') THEN
    RAISE EXCEPTION 'the upgrade changed existing tickets, people or codes';
  END IF;
  IF to_regprocedure('public.import_tickets(text,jsonb,text,boolean,boolean)') IS NOT NULL THEN
    RAISE EXCEPTION 'the upgrade left the five-argument import next to the new one';
  END IF;
END;
$$;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'fd000000-0000-4000-8000-000000000001', false),
       set_config('request.jwt.claims', '{"sub":"fd000000-0000-4000-8000-000000000001","email":"org@fest.test","is_anonymous":false,"amr":[{"method":"otp","timestamp":1}]}', false);
-- An editor from before schema 15 (five named arguments) and a new one both import.
SELECT public.import_tickets(p_source => 'tickettailor', p_rows => '[{"external_id": "TT-1", "holder_name": "Lia Legacy", "holder_email": "lia@fest.test", "ticket_type": "Full Pass"}]'::jsonb,
                             p_file_name => NULL, p_complete => true, p_dry_run => false);
SELECT public.import_tickets('tickettailor', '[{"external_id": "TT-1", "holder_name": "Lia Legacy", "holder_email": "lia@fest.test", "ticket_type": "Full Pass", "pass_kind": "Full pass", "team": "Piroufae"}]'::jsonb,
                             NULL, true, false, false);
RESET ROLE;
DO $$
BEGIN
  IF (SELECT pass_kind FROM public.tickets WHERE external_id = 'TT-1') IS DISTINCT FROM 'Full pass'
     OR (SELECT team FROM public.attendees WHERE name = 'Lia Legacy') IS DISTINCT FROM 'Piroufae'
     OR (SELECT count(*) FROM public.attendees) <> 1 THEN
    RAISE EXCEPTION 'imports after the upgrade did not land as expected';
  END IF;
END;
$$;
SELECT 'app schema upgrade (14 → 15) tests passed';
