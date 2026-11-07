-- Pass kinds and the door list's details (schema 15), against REAL PostgreSQL. Runs after
-- identity.sql in the same database and reuses its helpers (test_support.person, act_org,
-- assert_error) and people. The rows mirror a real Ticket Tailor door list: the buyer's name
-- and email on every ticket of an order, the attendee's own answer apart.

-- ── Rights ──────────────────────────────────────────────────────────────────
DO $$
BEGIN
  PERFORM test_support.assert_true(
    has_column_privilege('authenticated', 'public.attendees', 'team', 'INSERT,UPDATE')
    AND has_column_privilege('authenticated', 'public.attendees', 'dance_role', 'INSERT,UPDATE')
    AND has_column_privilege('authenticated', 'public.tickets', 'pass_kind', 'INSERT,UPDATE')
    AND has_column_privilege('authenticated', 'public.wristband_codes', 'pass_kind', 'INSERT,UPDATE')
    AND NOT has_column_privilege('anon', 'public.attendees', 'team', 'SELECT,INSERT,UPDATE')
    AND NOT has_column_privilege('authenticated', 'public.wristband_codes', 'batch', 'UPDATE'),
    'organizers write team, role and pass kinds; nothing more');
  PERFORM test_support.assert_true(
    to_regprocedure('public.import_tickets(text,jsonb,text,boolean,boolean)') IS NULL
    AND to_regprocedure('public.import_tickets(text,jsonb,text,boolean,boolean,boolean)') IS NOT NULL,
    'one import function (two overloads would make PostgREST refuse the call)');
END;
$$;

-- ── A door list ─────────────────────────────────────────────────────────────
SET ROLE authenticated;
SELECT test_support.act_org();
DO $$
DECLARE
  r jsonb := public.import_tickets('tt-door', $j$[
    {"external_id": "Xk7Pq2R", "holder_name": "Jonas Becker", "buyer_name": "Jonas Becker", "buyer_email": "jonas@door.test",
     "ticket_type": "Mystery Full Pass", "pass_kind": "Full pass", "order_ref": "500001", "team": "Piroufae", "dance_role": "Leader", "instagram": "@jonas.dances"},
    {"external_id": "Lm3Np8W", "holder_name": "Lena Vogel", "buyer_name": "Jonas Becker", "buyer_email": "jonas@door.test",
     "ticket_type": "Mystery Full Pass", "pass_kind": "Full pass", "order_ref": "500001", "team": "Spinvokers", "dance_role": "Follower"},
    {"external_id": "Tr0R1ka", "holder_name": "Katharina Brandt", "holder_alias": "Kati", "buyer_name": "Katharina Brandt", "buyer_email": "kati@door.test",
     "ticket_type": "Battle Pass", "pass_kind": "Battle pass", "order_ref": "70000001", "dance_role": "Role Rotation", "instagram": "Max Mustermann"},
    {"external_id": "Ek4Ln01", "holder_name": "Erik Lund", "holder_alias": "erik lund", "buyer_name": "Erik Lund", "buyer_email": "erik@door.test",
     "ticket_type": "Full Pass", "pass_kind": "Full pass", "order_ref": "500002"},
    {"external_id": "Ek4Ln02", "holder_name": "Erik Lund", "buyer_name": "Erik Lund", "buyer_email": "erik@door.test",
     "ticket_type": "Full Pass", "pass_kind": "Full pass", "order_ref": "500002"},
    {"external_id": "T0mHnd5", "buyer_name": "Tom Hendriks", "buyer_email": "tom@door.test", "ticket_type": "Mistery Full Pass", "pass_kind": "Full pass"}
  ]$j$::jsonb, 'export_doorlist.csv', true, false, false);
BEGIN
  PERFORM test_support.assert_true(r @> '{"tickets_new": 6, "people_created": 6, "tickets_grouped": 0}'::jsonb, 'door list report: ' || r::text);
END;
$$;
RESET ROLE;
SELECT test_support.assert_true(
  test_support.person('Lena Vogel') IS NOT NULL AND test_support.person('Lena Vogel') <> test_support.person('Jonas Becker')
  AND (SELECT email = 'jonas@door.test' FROM public.attendees WHERE name = 'Lena Vogel'),
  'a friend in a group order is a person of their own, reachable through the buyer''s email');
SELECT test_support.assert_true(
  (SELECT count(*) = 2 FROM public.attendees WHERE name = 'Erik Lund'),
  'with grouping off, two tickets with the same name and email are two people (the buyer left the friend''s name blank)');
SELECT test_support.assert_true(
  (SELECT holder_alias = 'Kati' AND buyer_name = 'Katharina Brandt' AND pass_kind = 'Battle pass' FROM public.tickets WHERE external_id = 'Tr0R1ka')
  AND (SELECT holder_alias IS NULL FROM public.tickets WHERE external_id = 'Ek4Ln01'),
  'buyer name, attendee answer and pass kind are kept; an answer equal to the name is not repeated');
SELECT test_support.assert_true(
  (SELECT team = 'Piroufae' AND dance_role = 'Leader' AND instagram = 'jonas.dances' FROM public.attendees WHERE name = 'Jonas Becker')
  AND (SELECT team IS NULL AND dance_role = 'Role Rotation' AND instagram IS NULL FROM public.attendees WHERE name = 'Katharina Brandt'),
  'team, role and a valid Instagram handle fill the new person; a name in the Instagram box is dropped');
SELECT test_support.assert_true(
  (SELECT name = 'Tom Hendriks' FROM public.attendees a JOIN public.tickets t ON t.attendee_id = a.id WHERE t.external_id = 'T0mHnd5'),
  'without an attendee name the buyer''s name names the person');

-- ── The desk's corrections survive the next import ──────────────────────────
SET ROLE authenticated;
SELECT test_support.act_org();
UPDATE public.attendees SET team = 'Eledancers' WHERE name = 'Katharina Brandt';
UPDATE public.attendees SET team = 'Eledancers' WHERE name = 'Lena Vogel';
DO $$
DECLARE
  r jsonb := public.import_tickets('tt-door', $j$[
    {"external_id": "Lm3Np8W", "holder_name": "Lena Vogel", "buyer_name": "Jonas Becker", "buyer_email": "jonas@door.test",
     "ticket_type": "Mystery Full Pass", "pass_kind": "Full pass", "order_ref": "500001", "team": "Spinvokers", "dance_role": "Follower"},
    {"external_id": "Tr0R1ka", "holder_name": "Katharina Brandt", "holder_alias": "Kati", "buyer_name": "Katharina Brandt", "buyer_email": "kati@door.test",
     "ticket_type": "Battle Pass", "pass_kind": "Battle", "order_ref": "70000001", "dance_role": "Role Rotation"}
  ]$j$::jsonb, NULL, false, false, false);
BEGIN
  PERFORM test_support.assert_true(r @> '{"tickets_updated": 1, "tickets_unchanged": 1, "people_created": 0}'::jsonb, 'second import report: ' || r::text);
END;
$$;
-- Schema 14's call (no p_group) still resolves, and still groups.
SELECT public.import_tickets('tt-door', '[{"external_id": "Xk7Pq2R-addon", "holder_name": "Jonas Becker", "buyer_email": "jonas@door.test", "ticket_type": "Workshop"}]'::jsonb);
RESET ROLE;
SELECT test_support.assert_true(
  (SELECT team = 'Eledancers' FROM public.attendees WHERE name = 'Lena Vogel')
  AND (SELECT team = 'Eledancers' FROM public.attendees WHERE name = 'Katharina Brandt')
  AND (SELECT pass_kind = 'Battle' FROM public.tickets WHERE external_id = 'Tr0R1ka'),
  'an organizer''s team never gets overwritten by the list; the ticket''s own fields follow the list');
SELECT test_support.assert_true(
  (SELECT attendee_id = test_support.person('Jonas Becker') FROM public.tickets WHERE external_id = 'Xk7Pq2R-addon'),
  'a caller without p_group keeps schema 14''s grouping');

-- ── Pass kinds on wristband batches ─────────────────────────────────────────
SET ROLE authenticated;
SELECT test_support.act_org();
INSERT INTO public.wristband_codes (id, batch, base_url, pass_kind) VALUES ('BATT0001', 'Battle bands', 'https://social.door.test', 'Battle pass');
UPDATE public.wristband_codes SET pass_kind = 'Battle pass' WHERE batch = 'Battle bands';
SELECT test_support.assert_error($q$UPDATE public.wristband_codes SET pass_kind = '' WHERE batch = 'Battle bands'$q$, '23514', NULL);
SELECT test_support.act('b0000000-0000-4000-8000-000000000002', false);
UPDATE public.wristband_codes SET pass_kind = 'Full pass';
UPDATE public.attendees SET team = 'x';
RESET ROLE;
SELECT test_support.assert_true(
  (SELECT pass_kind = 'Battle pass' FROM public.wristband_codes WHERE id = 'BATT0001')
  AND NOT EXISTS (SELECT 1 FROM public.attendees WHERE team = 'x'),
  'only organizers relabel a batch or set a team');

-- ── The attendee's pass shows the pass kind and the team ────────────────────
UPDATE public.tickets SET pass_kind = 'Full pass' WHERE attendee_id = test_support.person('Pat Buyer');
UPDATE public.attendees SET team = 'Piroufae' WHERE name = 'Pat Buyer';
SET ROLE authenticated;
SELECT test_support.act('b0000000-0000-4000-8000-000000000002', false);
DO $$
DECLARE
  p jsonb := public.my_festival_pass();
BEGIN
  PERFORM test_support.assert_true(
    p -> 'pass' ->> 'team' = 'Piroufae' AND p -> 'pass' -> 'tickets' -> 0 ->> 'pass_kind' = 'Full pass',
    'the pass carries the team and each ticket''s pass kind: ' || p::text);
END;
$$;
RESET ROLE;

SELECT 'app door list (schema 15) tests passed';
