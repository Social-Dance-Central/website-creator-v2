-- One identity per person (schema 14): ticket imports, account links and wristbands,
-- against REAL PostgreSQL. Runs after rls.sql in the same database and reuses its
-- test_support helpers and its organizer ('a0…03', org@fest.test).

CREATE FUNCTION test_support.assert_error(statement text, state text, slug text)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  got_state text;
  got_message text;
BEGIN
  BEGIN
    EXECUTE statement;
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS got_state = RETURNED_SQLSTATE, got_message = MESSAGE_TEXT;
    IF got_state <> state OR (slug IS NOT NULL AND got_message <> slug) THEN
      RAISE EXCEPTION 'Expected % % from: % (got % %)', state, slug, statement, got_state, got_message;
    END IF;
    RETURN;
  END;
  RAISE EXCEPTION 'Expected % % from: %', state, slug, statement;
END;
$$;
-- A person's id by name (reads past RLS, whoever the test is acting as).
CREATE FUNCTION test_support.person(p_name text)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT id FROM public.attendees WHERE name = p_name;
$$;
CREATE FUNCTION test_support.person_row(p_name text)
RETURNS public.attendees LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT * FROM public.attendees WHERE name = p_name;
$$;
CREATE FUNCTION test_support.act_org()
RETURNS void LANGUAGE sql AS $$
  SELECT test_support.act('a0000000-0000-4000-8000-000000000003', false);
$$;
-- The newest emailed code of an account, as the app server takes it (service role).
CREATE FUNCTION test_support.take_code(p_claim uuid)
RETURNS text LANGUAGE sql SECURITY DEFINER AS $$
  SELECT code FROM public.take_email_claim(p_claim);
$$;
CREATE TABLE test_support.vars (name text PRIMARY KEY, value text);
GRANT ALL ON test_support.vars TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA test_support TO anon, authenticated, service_role;

INSERT INTO auth.users (id, email, email_confirmed_at, is_anonymous, raw_user_meta_data) VALUES
  ('b0000000-0000-4000-8000-000000000002', 'buyer@fest.test', now(), false, '{"display_name": "Pat Buyer"}'),   -- bought three tickets
  ('b0000000-0000-4000-8000-000000000003', 'other@fest.test', now(), false, '{"display_name": "Jo"}'),          -- ticket is under work@
  ('b0000000-0000-4000-8000-000000000004', 'gina@fest.test', now(), false, '{"display_name": "Gina"}'),        -- invited guest
  ('b0000000-0000-4000-8000-000000000005', 'Late@Fest.test', now(), false, '{}'),                              -- account before the list
  ('b0000000-0000-4000-8000-000000000006', 'maria@fest.test', NULL, false, '{}'),                              -- password pre-registration (unconfirmed)
  ('b0000000-0000-4000-8000-000000000007', NULL, NULL, true, '{}'),                                            -- anonymous
  ('b0000000-0000-4000-8000-000000000008', 'couple@fest.test', now(), false, '{"display_name": "Ann"}'),      -- two people, one email
  ('b0000000-0000-4000-8000-000000000009', 'ben@fest.test', now(), false, '{"display_name": "Ben"}');        -- Ben's own email

-- ── Static guarantees ───────────────────────────────────────────────────────
DO $$
DECLARE
  t text;
  f text;
BEGIN
  FOREACH t IN ARRAY ARRAY['account_emails', 'link_rejections', 'claim_tokens', 'claim_failures'] LOOP
    PERFORM test_support.assert_true(
      NOT has_table_privilege('anon', 'public.' || t, 'SELECT,INSERT,UPDATE,DELETE')
      AND NOT has_table_privilege('authenticated', 'public.' || t, 'SELECT,INSERT,UPDATE,DELETE')
      AND has_table_privilege('service_role', 'public.' || t, 'SELECT,INSERT,UPDATE,DELETE'),
      t || ' must be service-role only');
  END LOOP;
  FOREACH t IN ARRAY ARRAY['tickets', 'ticket_imports', 'wristband_events', 'wristband_blocks'] LOOP
    PERFORM test_support.assert_true(NOT has_table_privilege('anon', 'public.' || t, 'SELECT,INSERT,UPDATE,DELETE'), 'anon reaches ' || t);
    PERFORM test_support.assert_true(has_table_privilege('service_role', 'public.' || t, 'SELECT,INSERT,UPDATE,DELETE'), 'service role misses ' || t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['ticket_imports', 'wristband_events', 'wristband_blocks'] LOOP
    PERFORM test_support.assert_true(NOT has_table_privilege('authenticated', 'public.' || t, 'INSERT,UPDATE,DELETE'), t || ' is written by functions only');
  END LOOP;
  FOREACH t IN ARRAY ARRAY['user_id', 'linked_at', 'link_method', 'checked_in_at', 'ref'] LOOP
    PERFORM test_support.assert_true(NOT has_column_privilege('authenticated', 'public.attendees', t, 'INSERT,UPDATE'),
      'organizers write attendees.' || t);
  END LOOP;
  PERFORM test_support.assert_true(has_column_privilege('authenticated', 'public.attendees', 'kind', 'INSERT,UPDATE'), 'organizers set the kind');
  -- Internals are for the functions only.
  FOREACH f IN ARRAY ARRAY['app_account_user()', 'app_account_emails(uuid)', 'app_link_candidates(uuid,text)', 'app_try_auto_link(uuid)',
                           'app_pass_response(uuid,boolean)', 'app_attendee_json(uuid)', 'app_random_token(integer)', 'app_token_hash(text)',
                           'take_email_claim(uuid)'] LOOP
    PERFORM test_support.assert_true(
      NOT has_function_privilege('anon', 'public.' || f, 'EXECUTE') AND NOT has_function_privilege('authenticated', 'public.' || f, 'EXECUTE'),
      f || ' must not be callable by clients');
  END LOOP;
  PERFORM test_support.assert_true(has_function_privilege('service_role', 'public.take_email_claim(uuid)', 'EXECUTE'), 'the app server takes codes');
  FOREACH f IN ARRAY ARRAY['my_festival_pass()', 'choose_my_ticket(uuid)', 'request_email_claim(text)', 'verify_email_claim(text,text)',
                           'redeem_attendee_invite(text)', 'create_pairing_token()', 'import_tickets(text,jsonb,text,boolean,boolean,boolean)',
                           'assign_wristband(uuid,text,text,boolean)', 'report_wristband(text,text)', 'merge_attendees(uuid,uuid)', 'organizer_accounts()'] LOOP
    PERFORM test_support.assert_true(
      NOT has_function_privilege('anon', 'public.' || f, 'EXECUTE') AND has_function_privilege('authenticated', 'public.' || f, 'EXECUTE'),
      f || ' must be callable by signed-in users only');
  END LOOP;
  -- Helpers behave.
  PERFORM test_support.assert_true(public.app_name_key('  José   GARCÍA ') = 'jose garcia', 'name key folds case, accents and spaces');
  PERFORM test_support.assert_true(public.app_name_key('   ') IS NULL, 'an empty name has no key');
  PERFORM test_support.assert_true(public.app_clean_email(' Maria@Fest.TEST ') = 'maria@fest.test', 'emails are trimmed and lower-cased');
  PERFORM test_support.assert_true(public.app_clean_email('tom at fest') IS NULL AND public.app_clean_email('a@b') IS NULL, 'non-emails are dropped');
  PERFORM test_support.assert_true(public.app_clean_token(' abcd-efil o ') = 'ABCDEF110', 'tokens take Crockford aliases');
  PERFORM test_support.assert_true(public.app_random_token(40) ~ '^[0-9A-HJKMNP-TV-Z]{40}$', 'random tokens use the wristband alphabet');
  -- Existing people got a ref (rls.sql's attendees predate this file's imports).
  PERFORM test_support.assert_true((SELECT bool_and(ref ~ '^[0-9A-HJKMNP-TV-Z]{7}$') AND count(*) = count(DISTINCT ref) FROM public.attendees),
    'every person has a unique 7-character ref');
END;
$$;

-- ── Who may import ──────────────────────────────────────────────────────────
SET ROLE authenticated;
SELECT test_support.act('a0000000-0000-4000-8000-000000000004', false);
SELECT test_support.assert_error($q$SELECT public.import_tickets('tickettailor', '[]'::jsonb)$q$, '42501', 'organizers only');
SELECT test_support.act_amr('a0000000-0000-4000-8000-000000000003', false, '[{"method": "password", "timestamp": 1}]'::jsonb);
SELECT test_support.assert_error($q$SELECT public.import_tickets('tickettailor', '[]'::jsonb)$q$, '42501', 'organizers only');
SELECT test_support.act_org();
SELECT test_support.assert_error($q$SELECT public.import_tickets('Ticket Tailor', '[]'::jsonb)$q$, '22023', 'bad_source');
SELECT test_support.assert_error($q$SELECT public.import_tickets('tickettailor', '{}'::jsonb)$q$, '22023', 'bad_rows');
SELECT test_support.assert_error(
  $q$SELECT public.import_tickets('tickettailor', (SELECT jsonb_agg(jsonb_build_object('external_id', g::text)) FROM generate_series(1, 5001) g))$q$,
  '22023', 'too_many_rows');
-- An attendee reads no tickets.
SELECT test_support.act('b0000000-0000-4000-8000-000000000002', false);
SELECT test_support.assert_denied($q$SELECT public.import_tickets('tickettailor', '[]'::jsonb)$q$);
RESET ROLE;

-- ── First import: dry run, then for real ────────────────────────────────────
INSERT INTO test_support.vars VALUES ('list1', $j$[
  {"external_id": "TT-1", "holder_name": "Maria Garcia", "holder_email": "Maria@Fest.test", "ticket_type": "Full pass", "order_ref": "O-1"},
  {"external_id": "TT-2", "holder_name": "maria  garcía", "holder_email": "maria@fest.test", "ticket_type": "Party add-on", "order_ref": "O-1"},
  {"external_id": "TT-3", "holder_name": "Alex", "buyer_email": "buyer@fest.test", "ticket_type": "Full pass", "order_ref": "O-2"},
  {"external_id": "TT-4", "holder_name": "Sam", "buyer_email": "buyer@fest.test", "ticket_type": "Full pass", "order_ref": "O-2"},
  {"external_id": "TT-5", "holder_name": "Pat Buyer", "holder_email": "buyer@fest.test", "buyer_email": "buyer@fest.test", "ticket_type": "Full pass", "order_ref": "O-2"},
  {"external_id": "TT-6", "holder_name": "Jo Work", "holder_email": "work@fest.test", "ticket_type": "Full pass"},
  {"external_id": "TT-7", "holder_name": "Late Larry", "holder_email": "late@fest.test", "ticket_type": "Full pass"},
  {"external_id": "TT-8", "holder_name": "Ann", "holder_email": "couple@fest.test", "ticket_type": "Full pass"},
  {"external_id": "TT-9", "holder_name": "Ben", "holder_email": "couple@fest.test", "ticket_type": "Full pass"},
  {"external_id": "TT-10"},
  {"external_id": "TT-11", "holder_name": "Refunded Rita", "holder_email": "rita@fest.test", "status": "void"},
  {"external_id": "TT-12", "holder_name": "Typo Tom", "holder_email": "tom at fest"},
  {"holder_name": "No Id"},
  {"external_id": "TT-1", "holder_name": "Dup"},
  {"external_id": "TT-15", "status": "weird"},
  "not an object"
]$j$);
SET ROLE authenticated;
SELECT test_support.act_org();
DO $$
DECLARE
  r jsonb := public.import_tickets('tickettailor', (SELECT value::jsonb FROM test_support.vars WHERE name = 'list1'), 'tt.csv', false, true);
BEGIN
  PERFORM test_support.assert_true(
    r @> '{"dry_run": true, "import_id": null, "rows": 16, "people_created": 11, "tickets_new": 12, "tickets_grouped": 1,
           "bad_emails": 1, "skipped": 4, "accounts_linked": 1, "accounts_ambiguous": 2}'::jsonb,
    'dry-run report: ' || r::text);
  PERFORM test_support.assert_true(
    (r -> 'skipped_rows') = '[{"row": 13, "reason": "missing_id"}, {"row": 14, "reason": "duplicate_in_file", "external_id": "TT-1"},
                              {"row": 15, "reason": "bad_status", "external_id": "TT-15"}, {"row": 16, "reason": "not_an_object"}]'::jsonb,
    'skipped rows: ' || (r -> 'skipped_rows')::text);
END;
$$;
RESET ROLE;
SELECT test_support.assert_true(
  (SELECT count(*) = 0 FROM public.tickets) AND (SELECT count(*) = 0 FROM public.ticket_imports)
  AND (SELECT count(*) = 3 FROM public.attendees)
  AND NOT EXISTS (SELECT 1 FROM public.attendees WHERE user_id IS NOT NULL),
  'a dry run changes nothing');

SET ROLE authenticated;
SELECT test_support.act_org();
DO $$
DECLARE
  r jsonb := public.import_tickets('tickettailor', (SELECT value::jsonb FROM test_support.vars WHERE name = 'list1'), 'tt.csv');
BEGIN
  PERFORM test_support.assert_true(
    r @> '{"dry_run": false, "people_created": 11, "tickets_new": 12, "tickets_grouped": 1, "accounts_linked": 1, "accounts_ambiguous": 2}'::jsonb
    AND r ->> 'import_id' IS NOT NULL,
    'import report: ' || r::text);
END;
$$;
RESET ROLE;
SELECT test_support.assert_true(
  (SELECT count(*) = 2 FROM public.tickets WHERE attendee_id = test_support.person('Maria Garcia'))
  AND (SELECT kind = 'ticket' AND email = 'maria@fest.test' FROM public.attendees WHERE name = 'Maria Garcia'),
  'a pass and an add-on with the same email and name are one person');
SELECT test_support.assert_true(
  (SELECT count(DISTINCT attendee_id) = 3 FROM public.tickets WHERE match_email = 'buyer@fest.test'),
  'tickets a buyer bought for others are separate people');
SELECT test_support.assert_true(
  (SELECT match_email = 'buyer@fest.test' AND holder_email IS NULL FROM public.tickets WHERE external_id = 'TT-3'),
  'without a holder email the buyer''s email is the one to prove');
SELECT test_support.assert_true(
  (SELECT a.name = 'Ticket TT-10' AND a.email IS NULL FROM public.attendees a JOIN public.tickets t ON t.attendee_id = a.id WHERE t.external_id = 'TT-10'),
  'a ticket without a name or email still gets a person');
SELECT test_support.assert_true(
  (SELECT holder_email IS NULL FROM public.tickets WHERE external_id = 'TT-12'), 'an invalid email is dropped, the ticket kept');
SELECT test_support.assert_true(
  (SELECT user_id = 'b0000000-0000-4000-8000-000000000005' AND link_method = 'email_auto' AND linked_at IS NOT NULL
   FROM public.attendees WHERE name = 'Late Larry'),
  'an account that existed before the list is linked by the import (email compared case-insensitively)');
SELECT test_support.assert_true(
  (SELECT count(*) = 0 FROM public.attendees WHERE user_id IN ('b0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000008')),
  'an account with several matches is never linked automatically');
SELECT test_support.assert_true(
  (SELECT count(*) = 0 FROM public.attendees WHERE user_id = 'b0000000-0000-4000-8000-000000000006'),
  'an unconfirmed (password) user is never linked');
SELECT test_support.assert_true((SELECT count(*) = 1 FROM public.ticket_imports WHERE report ->> 'tickets_new' = '12'), 'the import is logged with its report');

-- Same list again: nothing new, nothing duplicated.
SET ROLE authenticated;
SELECT test_support.act_org();
DO $$
DECLARE
  r jsonb := public.import_tickets('tickettailor', (SELECT value::jsonb FROM test_support.vars WHERE name = 'list1'));
BEGIN
  PERFORM test_support.assert_true(
    r @> '{"people_created": 0, "tickets_new": 0, "tickets_updated": 0, "tickets_unchanged": 12, "accounts_linked": 0}'::jsonb,
    're-import report: ' || r::text);
END;
$$;

-- A complete list later: a refund, a name change, a new ticket, one ticket gone.
DO $$
DECLARE
  r jsonb := public.import_tickets('tickettailor', $j$[
    {"external_id": "TT-1", "holder_name": "Maria Garcia", "holder_email": "Maria@Fest.test", "ticket_type": "Full pass", "order_ref": "O-1"},
    {"external_id": "TT-2", "holder_name": "maria  garcía", "holder_email": "maria@fest.test", "ticket_type": "Party add-on", "order_ref": "O-1"},
    {"external_id": "TT-3", "holder_name": "Alex Smith", "buyer_email": "buyer@fest.test", "ticket_type": "Full pass", "order_ref": "O-2"},
    {"external_id": "TT-4", "holder_name": "Sam", "buyer_email": "buyer@fest.test", "ticket_type": "Full pass", "order_ref": "O-2", "status": "void"},
    {"external_id": "TT-5", "holder_name": "Pat Buyer", "holder_email": "buyer@fest.test", "buyer_email": "buyer@fest.test", "ticket_type": "Full pass", "order_ref": "O-2"},
    {"external_id": "TT-7", "holder_name": "Late Larry", "holder_email": "late@fest.test", "ticket_type": "Full pass"},
    {"external_id": "TT-8", "holder_name": "Ann", "holder_email": "couple@fest.test", "ticket_type": "Full pass"},
    {"external_id": "TT-9", "holder_name": "Ben", "holder_email": "couple@fest.test", "ticket_type": "Full pass"},
    {"external_id": "TT-10"},
    {"external_id": "TT-11", "holder_name": "Refunded Rita", "holder_email": "rita@fest.test", "status": "void"},
    {"external_id": "TT-12", "holder_name": "Typo Tom", "holder_email": "tom at fest"},
    {"external_id": "TT-13", "holder_name": "New Nina", "holder_email": "nina@fest.test", "ticket_type": "Day pass"}
  ]$j$::jsonb, 'tt-final.csv', true);
BEGIN
  PERFORM test_support.assert_true(
    r @> '{"tickets_new": 1, "people_created": 1, "tickets_updated": 2, "tickets_voided": 1, "tickets_unchanged": 9,
           "tickets_missing_now": 1, "tickets_missing_total": 1}'::jsonb,
    'complete-list report: ' || r::text);
END;
$$;
-- The same person on another platform (other id format) joins the existing person.
DO $$
DECLARE
  r jsonb := public.import_tickets('other-platform', '[{"external_id": "1001", "holder_name": "JO WORK", "holder_email": "work@fest.test", "ticket_type": "Workshop"}]'::jsonb);
BEGIN
  PERFORM test_support.assert_true(r @> '{"people_created": 0, "tickets_grouped": 1}'::jsonb, 'second platform report: ' || r::text);
END;
$$;
-- The same id on two platforms is two tickets.
SELECT public.import_tickets('other-platform', '[{"external_id": "TT-1", "holder_name": "Someone Else"}]'::jsonb);
RESET ROLE;
SELECT test_support.assert_true(
  (SELECT status = 'void' FROM public.tickets WHERE external_id = 'TT-4')
  AND (SELECT missing_since IS NOT NULL AND status = 'valid' FROM public.tickets WHERE external_id = 'TT-6')
  AND (SELECT missing_since IS NULL FROM public.tickets WHERE external_id = 'TT-5'),
  'refunds go void (never deleted); a ticket missing from a complete list is only flagged');
SELECT test_support.assert_true(test_support.person('Alex Smith') IS NOT NULL AND test_support.person('Alex') IS NULL,
  'the list keeps the name of a person made from one ticket');
SELECT test_support.assert_true(
  (SELECT count(*) = 2 FROM public.tickets WHERE attendee_id = test_support.person('Jo Work'))
  AND (SELECT count(*) = 2 FROM public.tickets WHERE external_id = 'TT-1'),
  'ids are unique per platform; the same person across platforms is one person');

-- ── Accounts: automatic link, chooser, an admin's unlink ────────────────────
-- Maria signs up after the import (the password pre-registration was replaced by her code sign-in).
UPDATE auth.users SET email_confirmed_at = now(), raw_user_meta_data = '{"display_name": "Maria"}' WHERE id = 'b0000000-0000-4000-8000-000000000006';
SET ROLE authenticated;
-- A password session for her address gets nothing (schema 12 rule).
SELECT test_support.act_amr('b0000000-0000-4000-8000-000000000006', false, '[{"method": "password", "timestamp": 1}]'::jsonb);
SELECT test_support.assert_error($q$SELECT public.my_festival_pass()$q$, '42501', 'account_session_required');
SELECT test_support.act('b0000000-0000-4000-8000-000000000007', true);
SELECT test_support.assert_error($q$SELECT public.my_festival_pass()$q$, '42501', 'account_session_required');
SELECT test_support.assert_error($q$SELECT public.create_pairing_token()$q$, '42501', 'account_session_required');
SELECT test_support.act('b0000000-0000-4000-8000-000000000006', false);
DO $$
DECLARE
  p jsonb := public.my_festival_pass();
BEGIN
  PERFORM test_support.assert_true(
    p -> 'pass' ->> 'name' = 'Maria Garcia' AND (p ->> 'new_link')::boolean AND p -> 'pass' ->> 'link_method' = 'email_auto'
    AND jsonb_array_length(p -> 'pass' -> 'tickets') = 2 AND p -> 'pass' ->> 'ref' ~ '^[0-9A-HJKMNP-TV-Z]{7}$'
    AND p -> 'candidates' = '[]'::jsonb,
    'the single email match is linked on first open: ' || p::text);
  p := public.my_festival_pass();
  PERFORM test_support.assert_true(NOT (p ->> 'new_link')::boolean AND p -> 'pass' ->> 'name' = 'Maria Garcia', 'the link is stable');
  -- An account reads only its own pass, never the tables.
  PERFORM test_support.assert_true((SELECT count(*) = 0 FROM public.tickets) AND (SELECT count(*) = 0 FROM public.attendees),
    'an account reads no tickets or people directly');
  -- Schema 17: an attendee cannot unlink their own pass ("Not me" is gone).
  PERFORM test_support.assert_true(to_regprocedure('public.unlink_my_pass()') IS NULL, 'attendees have no unlink');
END;
$$;
-- Only an admin unlinks; the account's email never links that person again by itself.
SELECT test_support.act_org();
SELECT test_support.assert_true(
  public.organizer_unlink_account(test_support.person('Maria Garcia')) IS NOT NULL
  AND public.organizer_unlink_account(test_support.person('Maria Garcia')) IS NOT NULL,
  'an admin unlinks (twice is fine)');
SELECT test_support.act('b0000000-0000-4000-8000-000000000006', false);
DO $$
DECLARE
  p jsonb := public.my_festival_pass();
BEGIN
  PERFORM test_support.assert_true(p -> 'pass' = 'null'::jsonb AND p -> 'candidates' = '[]'::jsonb,
    'an unlinked match is never offered or linked again automatically: ' || p::text);
END;
$$;

-- The buyer: two valid matches (the refunded one is not offered), chooses one.
SELECT test_support.act('b0000000-0000-4000-8000-000000000002', false);
DO $$
DECLARE
  p jsonb := public.my_festival_pass();
BEGIN
  PERFORM test_support.assert_true(
    p -> 'pass' = 'null'::jsonb
    AND (SELECT array_agg(c ->> 'name' ORDER BY c ->> 'name') FROM jsonb_array_elements(p -> 'candidates') c) = ARRAY['Alex Smith', 'Pat Buyer']
    AND p -> 'candidates' -> 0 -> 'ticket_types' = '["Full pass"]'::jsonb,
    'several matches are offered with names and ticket types: ' || p::text);
END;
$$;
SELECT test_support.assert_error(format('SELECT public.choose_my_ticket(%L)', test_support.person('Sam')), '42501', 'not_your_ticket');
SELECT test_support.assert_error(format('SELECT public.choose_my_ticket(%L)', test_support.person('Late Larry')), '42501', 'not_your_ticket');
SELECT test_support.assert_true(
  (public.choose_my_ticket(test_support.person('Pat Buyer')) -> 'pass' ->> 'link_method') = 'email_chosen', 'the buyer chose their own ticket');
SELECT test_support.assert_error(format('SELECT public.choose_my_ticket(%L)', test_support.person('Alex Smith')), '23505', 'already_linked');

-- Two people sharing one email: the first takes one; the other uses their own address.
SELECT test_support.act('b0000000-0000-4000-8000-000000000008', false);
SELECT public.choose_my_ticket(test_support.person('Ann'));
SELECT test_support.act('b0000000-0000-4000-8000-000000000009', false);
SELECT test_support.assert_true(
  (SELECT p -> 'pass' = 'null'::jsonb AND p -> 'candidates' = '[]'::jsonb FROM public.my_festival_pass() p), 'Ben''s own email matches nothing');

-- ── Ticket under another email: a code to that email ────────────────────────
SELECT test_support.act('b0000000-0000-4000-8000-000000000003', false);
SELECT test_support.assert_error($q$SELECT public.request_email_claim('nope')$q$, '22023', 'bad_email');
INSERT INTO test_support.vars SELECT 'claim_nomatch', public.request_email_claim('nobody@fest.test')::text;
INSERT INTO test_support.vars SELECT 'claim_work', public.request_email_claim(' Work@Fest.test ')::text;
RESET ROLE;
SELECT test_support.assert_true(
  test_support.take_code((SELECT value::uuid FROM test_support.vars WHERE name = 'claim_nomatch')) IS NULL,
  'no code is sent for an email without an unlinked ticket (and the answer looked the same)');
INSERT INTO test_support.vars SELECT 'code_work', test_support.take_code((SELECT value::uuid FROM test_support.vars WHERE name = 'claim_work'));
SELECT test_support.assert_true(
  (SELECT value ~ '^[0-9]{6}$' FROM test_support.vars WHERE name = 'code_work')
  AND test_support.take_code((SELECT value::uuid FROM test_support.vars WHERE name = 'claim_work')) IS NULL
  AND (SELECT code IS NULL FROM public.claim_tokens WHERE id = (SELECT value::uuid FROM test_support.vars WHERE name = 'claim_work')),
  'the app server takes a 6-digit code once; the plain code is not kept');
SET ROLE authenticated;
SELECT test_support.act('b0000000-0000-4000-8000-000000000003', false);
SELECT test_support.assert_true(
  (public.verify_email_claim('work@fest.test', CASE WHEN (SELECT value FROM test_support.vars WHERE name = 'code_work') = '000000' THEN '000001' ELSE '000000' END) ->> 'status') = 'wrong_code',
  'a wrong code is refused');
-- Another account cannot use Jo's code.
SELECT test_support.act('b0000000-0000-4000-8000-000000000009', false);
SELECT test_support.assert_true(
  (public.verify_email_claim('work@fest.test', (SELECT value FROM test_support.vars WHERE name = 'code_work')) ->> 'status') = 'expired',
  'a code only works for the account that asked for it');
SELECT test_support.act('b0000000-0000-4000-8000-000000000003', false);
DO $$
DECLARE
  p jsonb := public.verify_email_claim('work@fest.test', (SELECT value FROM test_support.vars WHERE name = 'code_work'));
BEGIN
  PERFORM test_support.assert_true(
    p ->> 'status' = 'ok' AND p -> 'pass' ->> 'name' = 'Jo Work' AND p -> 'pass' ->> 'link_method' = 'email_code'
    AND jsonb_array_length(p -> 'pass' -> 'tickets') = 2,
    'the right code links the ticket under the other email (missing from the list, still valid): ' || p::text);
END;
$$;
SELECT test_support.assert_error($q$SELECT public.request_email_claim('x@fest.test')$q$, '23505', 'already_linked');
-- Wrong codes run out; requests are rate-limited.
SELECT test_support.act('b0000000-0000-4000-8000-000000000009', false);
SELECT public.request_email_claim('couple@fest.test');
DO $$
DECLARE
  s text;
BEGIN
  FOR i IN 1..5 LOOP
    s := public.verify_email_claim('couple@fest.test', 'abcdef') ->> 'status';
  END LOOP;
  PERFORM test_support.assert_true(s = 'too_many_attempts', 'five wrong codes lock the code, got ' || s);
  PERFORM test_support.assert_true((public.verify_email_claim('couple@fest.test', 'abcdef') ->> 'status') = 'too_many_attempts', 'and it stays locked');
  FOR i IN 1..4 LOOP
    PERFORM public.request_email_claim('couple@fest.test');
  END LOOP;
END;
$$;
SELECT test_support.assert_error($q$SELECT public.request_email_claim('couple@fest.test')$q$, '54000', 'too_many_requests');

-- ── Guests: an organizer's invite ───────────────────────────────────────────
SELECT test_support.act_org();
INSERT INTO public.attendees (name, kind, notes) VALUES ('Gina Guest', 'guest', 'Artist''s partner');
INSERT INTO public.attendees (name, kind, email) VALUES ('Eve Email', 'guest', 'eve@fest.test');
INSERT INTO test_support.vars SELECT 'invite', public.create_attendee_invite(test_support.person('Gina Guest')) ->> 'code';
SELECT test_support.assert_true((SELECT value ~ '^[0-9A-HJKMNP-TV-Z]{12}$' FROM test_support.vars WHERE name = 'invite'), 'invite codes are 12 characters');
SELECT test_support.assert_error(format('SELECT public.create_attendee_invite(%L)', test_support.person('Pat Buyer')), '23505', 'attendee_linked');
SELECT test_support.act('b0000000-0000-4000-8000-000000000004', false);
SELECT test_support.assert_error(format('SELECT public.create_attendee_invite(%L)', test_support.person('Gina Guest')), '42501', 'organizers only');
SELECT test_support.assert_true((public.redeem_attendee_invite('WRONGWRONG12') ->> 'status') = 'invalid', 'a wrong invite is refused');
DO $$
DECLARE
  code text := (SELECT value FROM test_support.vars WHERE name = 'invite');
  p jsonb := public.redeem_attendee_invite(lower(substr(code, 1, 6)) || '-' || lower(substr(code, 7)));
BEGIN
  PERFORM test_support.assert_true(p ->> 'status' = 'ok' AND p -> 'pass' ->> 'name' = 'Gina Guest' AND p -> 'pass' ->> 'link_method' = 'claim_code',
    'the invite links the guest (typed in lower case with a hyphen): ' || p::text);
END;
$$;
SELECT test_support.act('b0000000-0000-4000-8000-000000000009', false);
SELECT test_support.assert_true(
  (public.redeem_attendee_invite((SELECT value FROM test_support.vars WHERE name = 'invite')) ->> 'status') = 'invalid', 'an invite works once');
DO $$
BEGIN
  FOR i IN 1..10 LOOP
    PERFORM public.redeem_attendee_invite('GUESSGUESS' || lpad(i::text, 2, '0'));
  END LOOP;
  PERFORM test_support.assert_true((public.redeem_attendee_invite('ANYTHING') ->> 'status') = 'too_many_attempts', 'invite guessing is rate-limited');
END;
$$;
-- A guest the organizer entered with an email is matched like a ticket.
RESET ROLE;
INSERT INTO auth.users (id, email, email_confirmed_at, is_anonymous) VALUES ('b0000000-0000-4000-8000-000000000010', 'eve@fest.test', now(), false);
SET ROLE authenticated;
SELECT test_support.act('b0000000-0000-4000-8000-000000000010', false);
SELECT test_support.assert_true((public.my_festival_pass() -> 'pass' ->> 'name') = 'Eve Email', 'a guest with an email is linked by email');

-- ── Entrance: the pass QR ───────────────────────────────────────────────────
SELECT test_support.act('b0000000-0000-4000-8000-000000000009', false);
INSERT INTO test_support.vars SELECT 'pair', public.create_pairing_token() ->> 'token';
SELECT test_support.act('a0000000-0000-4000-8000-000000000004', false);
SELECT test_support.assert_error(format('SELECT public.resolve_pairing_token(%L)', (SELECT value FROM test_support.vars WHERE name = 'pair')), '42501', 'organizers only');
SELECT test_support.act_org();
DO $$
DECLARE
  who jsonb := public.resolve_pairing_token(lower((SELECT value FROM test_support.vars WHERE name = 'pair')));
BEGIN
  PERFORM test_support.assert_true(
    who ->> 'user_id' = 'b0000000-0000-4000-8000-000000000009' AND who ->> 'email' = 'ben@fest.test' AND who ->> 'display_name' = 'Ben'
    AND who -> 'attendee' = 'null'::jsonb,
    'staff see whose pass QR it is: ' || who::text);
  PERFORM test_support.assert_true(public.resolve_pairing_token('NOTATOKEN') IS NULL, 'an unknown pass QR resolves to nothing');
  PERFORM test_support.assert_true(
    public.organizer_link_account(test_support.person('Ben'), (who ->> 'user_id')::uuid, 'entrance_pair') ->> 'link_method' = 'entrance_pair',
    'staff link the pass to Ben at the entrance');
END;
$$;
SELECT test_support.assert_error(
  format('SELECT public.organizer_link_account(%L, %L)', test_support.person('Alex Smith'), 'b0000000-0000-4000-8000-000000000009'), '23505', 'account_linked');
SELECT test_support.assert_error(
  format('SELECT public.organizer_link_account(%L, %L)', test_support.person('Ben'), 'b0000000-0000-4000-8000-000000000002'), '23505', 'attendee_linked');
SELECT test_support.assert_error(
  format('SELECT public.organizer_link_account(%L, %L)', test_support.person('Alex Smith'), 'b0000000-0000-4000-8000-000000000007'), '22023', 'not_an_account');
SELECT test_support.assert_error(
  format('SELECT public.organizer_link_account(%L, %L, %L)', test_support.person('Alex Smith'), 'b0000000-0000-4000-8000-000000000009', 'email_auto'), '22023', 'bad_method');
-- The organizer re-links Maria after the unlink (clears the refusal).
SELECT public.organizer_link_account(test_support.person('Maria Garcia'), 'b0000000-0000-4000-8000-000000000006');
RESET ROLE;
SELECT test_support.assert_true(
  (SELECT link_method = 'organizer' FROM public.attendees WHERE name = 'Maria Garcia')
  AND NOT EXISTS (SELECT 1 FROM public.link_rejections WHERE user_id = 'b0000000-0000-4000-8000-000000000006' AND attendee_id = test_support.person('Maria Garcia')),
  'an organizer link clears the refusal');
UPDATE public.claim_tokens SET expires_at = now() - interval '1 second' WHERE kind = 'pairing';
SET ROLE authenticated;
SELECT test_support.act_org();
SELECT test_support.assert_true(public.resolve_pairing_token((SELECT value FROM test_support.vars WHERE name = 'pair')) IS NULL, 'an expired pass QR resolves to nothing');
-- The organizer's view of accounts.
SELECT test_support.assert_true(
  (SELECT attendee_id = test_support.person('Pat Buyer') AND display_name = 'Pat Buyer' FROM public.organizer_accounts() WHERE email = 'buyer@fest.test')
  AND NOT EXISTS (SELECT 1 FROM public.organizer_accounts() WHERE email IS NULL),
  'organizers list accounts with their person');
SELECT test_support.act('b0000000-0000-4000-8000-000000000002', false);
SELECT test_support.assert_error($q$SELECT * FROM public.organizer_accounts()$q$, '42501', 'organizers only');

-- ── Wristbands ──────────────────────────────────────────────────────────────
SELECT test_support.assert_error(format('SELECT public.assign_wristband(%L, %L)', test_support.person('Maria Garcia'), 'B0000001'), '42501', 'organizers only');
SELECT test_support.act_org();
SELECT test_support.assert_error(format('SELECT public.assign_wristband(%L, %L)', test_support.person('Maria Garcia'), 'B000000U'), '22023', 'bad_wristband');
SELECT public.assign_wristband(test_support.person('Maria Garcia'), 'b0000001');
SELECT test_support.assert_true(
  (test_support.person_row('Maria Garcia')).wristband_id = 'B0000001' AND (test_support.person_row('Maria Garcia')).checked_in_at IS NOT NULL,
  'attaching the first band checks the person in');
SELECT public.assign_wristband(test_support.person('Maria Garcia'), 'B0000001');  -- the same scan twice is fine
SELECT test_support.assert_error(format('SELECT public.assign_wristband(%L, %L)', test_support.person('Pat Buyer'), 'B0000001'), '23505', 'wristband_taken');
RESET ROLE;
UPDATE public.attendees SET checked_in_at = '2026-11-27T18:00:00Z' WHERE name = 'Maria Garcia';
SET ROLE authenticated;
SELECT test_support.act_org();
-- Lost: a new band replaces it, the old one is blocked for good.
SELECT test_support.assert_error(format('SELECT public.assign_wristband(%L, %L, %L)', test_support.person('Maria Garcia'), 'B0000002', 'eaten'), '22023', 'bad_reason');
SELECT public.assign_wristband(test_support.person('Maria Garcia'), 'B0000002', 'lost');
SELECT test_support.assert_true(
  (test_support.person_row('Maria Garcia')).wristband_id = 'B0000002'
  AND (test_support.person_row('Maria Garcia')).checked_in_at = '2026-11-27T18:00:00Z'
  AND (SELECT reason = 'lost' AND attendee_name = 'Maria Garcia' FROM public.wristband_blocks WHERE wristband_id = 'B0000001'),
  'a replaced lost band is blocked; the check-in time stays');
SELECT test_support.assert_error(format('SELECT public.assign_wristband(%L, %L)', test_support.person('Pat Buyer'), 'B0000001'), '23514', 'wristband_blocked');
-- Apps published before schema 14 write the column directly: the block holds there too.
SELECT test_support.assert_error(format('UPDATE public.attendees SET wristband_id = %L WHERE id = %L', 'B0000001', test_support.person('Pat Buyer')), '23514', 'wristband_blocked');
UPDATE public.attendees SET wristband_id = 'B0000005' WHERE id = test_support.person('Pat Buyer');
-- A swap does not block; reporting a band takes it off its wearer.
SELECT public.assign_wristband(test_support.person('Pat Buyer'), 'B0000006', 'swap');
SELECT test_support.assert_true(NOT EXISTS (SELECT 1 FROM public.wristband_blocks WHERE wristband_id = 'B0000005'), 'a swapped band is not blocked');
SELECT test_support.assert_true(public.report_wristband('B0000002', 'lost') ->> 'name' = 'Maria Garcia', 'reporting names the wearer');
SELECT test_support.assert_true(
  (test_support.person_row('Maria Garcia')).wristband_id IS NULL AND (test_support.person_row('Maria Garcia')).checked_in_at IS NOT NULL,
  'a reported band leaves its wearer; they stay checked in');
SELECT test_support.assert_true(public.report_wristband('B0000009', 'void') IS NULL, 'an unworn band can be voided');
SELECT public.unblock_wristband('B0000001');
SELECT public.assign_wristband(test_support.person('Maria Garcia'), 'B0000001');
-- A band on the wrong person is moved only on purpose.
SELECT public.assign_wristband(test_support.person('Alex Smith'), 'B0000003');
SELECT public.assign_wristband(test_support.person('Sam'), 'B0000003', NULL, true);
SELECT test_support.assert_true(
  (test_support.person_row('Alex Smith')).wristband_id IS NULL AND (test_support.person_row('Sam')).wristband_id = 'B0000003', 'the band moved');
SELECT test_support.act('b0000000-0000-4000-8000-000000000002', false);
SELECT test_support.assert_error($q$SELECT public.report_wristband('B0000003', 'lost')$q$, '42501', 'organizers only');
SELECT test_support.assert_true((SELECT count(*) = 0 FROM public.wristband_events) AND (SELECT count(*) = 0 FROM public.wristband_blocks),
  'attendees read no wristband history or blocks');
RESET ROLE;
SELECT test_support.assert_true(
  (SELECT array_agg(action || ':' || coalesce(reason, '-') ORDER BY id) FROM public.wristband_events WHERE wristband_id = 'B0000001')
    = ARRAY['attach:-', 'detach:lost', 'attach:-'],
  'band history: ' || (SELECT array_agg(action || ':' || coalesce(reason, '-') ORDER BY id) FROM public.wristband_events WHERE wristband_id = 'B0000001')::text);
SELECT test_support.assert_true(
  (SELECT array_agg(action || ':' || coalesce(reason, '-') || ':' || attendee_name ORDER BY id) FROM public.wristband_events WHERE wristband_id = 'B0000003')
    = ARRAY['attach:-:Alex Smith', 'detach:mistake:Alex Smith', 'attach:-:Sam'],
  'a moved band records the mistake');
SELECT test_support.assert_true(
  (SELECT array_agg(action || ':' || coalesce(reason, '-') ORDER BY id) FROM public.wristband_events WHERE wristband_id = 'B0000005')
    = ARRAY['attach:-', 'detach:swap'],
  'direct column writes are recorded too');

-- ── Merge and split ─────────────────────────────────────────────────────────
SET ROLE authenticated;
SELECT test_support.act_org();
-- Jo was added at the door with a band before anyone noticed the ticket.
INSERT INTO public.attendees (name, kind, wristband_id, notes) VALUES ('Jo W.', 'door', 'B0000004', 'paid cash');
SELECT test_support.assert_error(format('SELECT public.merge_attendees(%L, %L)', test_support.person('Jo Work'), test_support.person('Jo Work')), '22023', 'bad_merge');
SELECT test_support.assert_error(format('SELECT public.merge_attendees(%L, %L)', test_support.person('Jo Work'), test_support.person('Maria Garcia')), '23505', 'both_accounts');
SELECT test_support.assert_error(format('SELECT public.merge_attendees(%L, %L)', test_support.person('Sam'), test_support.person('Maria Garcia')), '23505', 'both_wristbands');
DO $$
DECLARE
  door uuid := test_support.person('Jo W.');
  m jsonb := public.merge_attendees(test_support.person('Jo Work'), door);
BEGIN
  PERFORM test_support.assert_true(
    m ->> 'wristband_id' = 'B0000004' AND m ->> 'user_id' = 'b0000000-0000-4000-8000-000000000003' AND m ->> 'notes' = 'paid cash'
    AND m ->> 'checked_in_at' IS NOT NULL AND test_support.person('Jo W.') IS NULL,
    'the door duplicate merges into the ticket holder: ' || m::text);
END;
$$;
RESET ROLE;
SELECT test_support.assert_true(
  (SELECT count(*) = 2 FROM public.tickets WHERE attendee_id = test_support.person('Jo Work'))
  AND (SELECT bool_and(attendee_id = test_support.person('Jo Work')) FROM public.wristband_events WHERE wristband_id = 'B0000004'),
  'the merged person keeps the tickets and the band history');
SET ROLE authenticated;
SELECT test_support.act_org();
SELECT test_support.assert_true(
  public.split_ticket((SELECT id FROM public.tickets WHERE source = 'tickettailor' AND external_id = 'TT-2')) ->> 'name' = 'maria garcía',
  'a wrongly grouped ticket becomes its own person');
SELECT test_support.assert_error(
  format('SELECT public.split_ticket(%L)', (SELECT id FROM public.tickets WHERE source = 'tickettailor' AND external_id = 'TT-1')), '22023', 'only_ticket');
-- Organizers cannot write the link, the check-in or the ref by hand.
SELECT test_support.assert_denied(format('UPDATE public.attendees SET user_id = NULL WHERE id = %L', test_support.person('Pat Buyer')));
SELECT test_support.assert_denied(format('UPDATE public.attendees SET checked_in_at = NULL WHERE id = %L', test_support.person('Pat Buyer')));
SELECT test_support.assert_denied(format('UPDATE public.attendees SET ref = %L WHERE id = %L', 'AAAAAAA', test_support.person('Pat Buyer')));
-- Deleting a person keeps their band history readable.
DELETE FROM public.attendees WHERE name = 'Sam';
RESET ROLE;
SELECT test_support.assert_true(
  (SELECT action = 'detach' AND reason = 'deleted' AND attendee_id IS NULL AND attendee_name = 'Sam'
   FROM public.wristband_events WHERE wristband_id = 'B0000003' ORDER BY id DESC LIMIT 1),
  'deleting a person records the band coming off');

-- ── An account deleted ──────────────────────────────────────────────────────
DELETE FROM auth.users WHERE id = 'b0000000-0000-4000-8000-000000000008';
SELECT test_support.assert_true(
  (SELECT user_id IS NULL AND link_method IS NULL AND linked_at IS NULL FROM public.attendees WHERE name = 'Ann'),
  'a deleted account leaves the person, unlinked');

-- For rerun.sql: refs never change when the setup runs again.
INSERT INTO test_support.vars SELECT 'maria_ref', ref FROM public.attendees WHERE name = 'Maria Garcia';

SELECT 'app identity (schema 14) tests passed';
