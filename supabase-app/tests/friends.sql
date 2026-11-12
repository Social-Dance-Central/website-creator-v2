-- A buyer gives their friends' tickets to the friends' emails (schema 18), against REAL
-- PostgreSQL. Runs after profile.sql in the same database and reuses its helpers. Its own
-- list: Rita bought three passes with her email, for herself, Tom and Uma.
INSERT INTO auth.users (id, email, email_confirmed_at, is_anonymous, raw_user_meta_data) VALUES
  ('b0000000-0000-4000-8000-000000000020', 'rita@friends.test', now(), false, '{"display_name": "Rita"}'),
  ('b0000000-0000-4000-8000-000000000021', 'tom@friends.test', now(), false, '{"display_name": "Tom"}'),
  ('b0000000-0000-4000-8000-000000000022', 'stranger@friends.test', now(), false, '{}'),
  ('b0000000-0000-4000-8000-000000000023', 'uma2@friends.test', now(), false, '{}');

DO $$
BEGIN
  PERFORM test_support.assert_true(
    NOT has_function_privilege('anon', 'public.my_friend_tickets()', 'EXECUTE')
    AND has_function_privilege('authenticated', 'public.my_friend_tickets()', 'EXECUTE')
    AND NOT has_function_privilege('anon', 'public.set_friend_ticket_email(uuid,text)', 'EXECUTE')
    AND has_function_privilege('authenticated', 'public.set_friend_ticket_email(uuid,text)', 'EXECUTE')
    AND NOT has_function_privilege('authenticated', 'public.app_friend_tickets(uuid)', 'EXECUTE')
    AND NOT has_column_privilege('authenticated', 'public.attendees', 'assigned_email', 'INSERT,UPDATE'),
    'a given email is set through set_friend_ticket_email only');
END;
$$;

SET ROLE authenticated;
SELECT test_support.act_org();
SELECT public.import_tickets('friendsfest', $j$[
  {"external_id": "FR-1", "holder_name": "Rita Buyer", "buyer_email": "rita@friends.test", "ticket_type": "Full pass", "order_ref": "FO-1"},
  {"external_id": "FR-2", "holder_name": "Tom Friend", "buyer_email": "rita@friends.test", "ticket_type": "Full pass", "order_ref": "FO-1"},
  {"external_id": "FR-3", "holder_name": "Uma Friend", "buyer_email": "rita@friends.test", "ticket_type": "Battle pass", "order_ref": "FO-1"}
]$j$::jsonb);

-- Who may not.
SELECT test_support.act('b0000000-0000-4000-8000-000000000007', true);
SELECT test_support.assert_error($q$SELECT public.my_friend_tickets()$q$, '42501', 'account_session_required');
SELECT test_support.assert_error(format('SELECT public.set_friend_ticket_email(%L, %L)', test_support.person('Tom Friend'), 'tom@friends.test'), '42501', 'account_session_required');

-- Before choosing her own ticket Rita has no friends' tickets to give.
SELECT test_support.act('b0000000-0000-4000-8000-000000000020', false);
DO $$
DECLARE
  p jsonb := public.my_festival_pass();
BEGIN
  PERFORM test_support.assert_true(p -> 'pass' = 'null'::jsonb AND jsonb_array_length(p -> 'candidates') = 3, 'three tickets, one email: Rita chooses: ' || p::text);
  PERFORM test_support.assert_true(public.my_friend_tickets() = '[]'::jsonb, 'nothing to give before choosing');
END;
$$;
SELECT test_support.assert_error(format('SELECT public.set_friend_ticket_email(%L, %L)', test_support.person('Tom Friend'), 'tom@friends.test'), '22023', 'no_pass');
SELECT public.choose_my_ticket(test_support.person('Rita Buyer'));
DO $$
DECLARE
  f jsonb := public.my_friend_tickets();
BEGIN
  PERFORM test_support.assert_true(
    (SELECT array_agg(x ->> 'name' ORDER BY x ->> 'name') FROM jsonb_array_elements(f) x) = ARRAY['Tom Friend', 'Uma Friend']
    AND f -> 0 -> 'ticket_types' = '["Full pass"]'::jsonb AND f -> 0 -> 'email' = 'null'::jsonb AND NOT (f -> 0 ->> 'in_app')::boolean,
    'after choosing, the other tickets bought with her email: ' || f::text);
END;
$$;
SELECT test_support.assert_error(format('SELECT public.set_friend_ticket_email(%L, %L)', test_support.person('Tom Friend'), 'not an email'), '22023', 'bad_email');
SELECT test_support.assert_error(format('SELECT public.set_friend_ticket_email(%L, %L)', test_support.person('Tom Friend'), ' Rita@Friends.TEST '), '22023', 'own_email');
SELECT test_support.assert_error(format('SELECT public.set_friend_ticket_email(%L, %L)', test_support.person('Rita Buyer'), 'x@friends.test'), '42501', 'not_your_ticket');
SELECT test_support.assert_error(format('SELECT public.set_friend_ticket_email(%L, %L)', test_support.person('Maria Garcia'), 'x@friends.test'), '42501', 'not_your_ticket');
SELECT test_support.assert_error($q$SELECT public.set_friend_ticket_email(NULL, 'x@friends.test')$q$, '42501', 'not_your_ticket');
DO $$
DECLARE
  f jsonb := public.set_friend_ticket_email(test_support.person('Tom Friend'), ' Tom@Friends.test ');
BEGIN
  PERFORM test_support.assert_true(
    (SELECT x ->> 'email' FROM jsonb_array_elements(f) x WHERE x ->> 'name' = 'Tom Friend') = 'tom@friends.test',
    'Rita gives Tom his ticket: ' || f::text);
END;
$$;
SELECT public.set_friend_ticket_email(test_support.person('Uma Friend'), 'uma@friends.test');
SELECT public.set_friend_ticket_email(test_support.person('Uma Friend'), '');
SELECT test_support.assert_true(
  (SELECT x -> 'email' FROM jsonb_array_elements(public.my_friend_tickets()) x WHERE x ->> 'name' = 'Uma Friend') = 'null'::jsonb,
  'an empty email takes a ticket back');
SELECT public.set_friend_ticket_email(test_support.person('Uma Friend'), 'uma2@friends.test');

-- Someone else cannot give Rita's tickets away.
SELECT test_support.act('b0000000-0000-4000-8000-000000000022', false);
SELECT test_support.assert_error(format('SELECT public.set_friend_ticket_email(%L, %L)', test_support.person('Tom Friend'), 'me@friends.test'), '22023', 'no_pass');

-- Tom signs in with the email Rita gave: his ticket links by itself.
SELECT test_support.act('b0000000-0000-4000-8000-000000000021', false);
DO $$
DECLARE
  p jsonb := public.my_festival_pass();
BEGIN
  PERFORM test_support.assert_true(p -> 'pass' ->> 'name' = 'Tom Friend' AND p -> 'pass' ->> 'link_method' = 'email_auto', 'the friend finds the ticket: ' || p::text);
END;
$$;
SELECT test_support.act('b0000000-0000-4000-8000-000000000020', false);
SELECT test_support.assert_true(
  (SELECT (x ->> 'in_app')::boolean FROM jsonb_array_elements(public.my_friend_tickets()) x WHERE x ->> 'name' = 'Tom Friend'),
  'Rita sees Tom in the app');
SELECT test_support.assert_error(format('SELECT public.set_friend_ticket_email(%L, %L)', test_support.person('Tom Friend'), 'tom2@friends.test'), '23505', 'already_linked');

-- "My ticket is under another email": a code goes to a given email, no longer to the buyer's.
SELECT test_support.act('b0000000-0000-4000-8000-000000000022', false);
INSERT INTO test_support.vars VALUES
  ('claim_given', public.request_email_claim('uma2@friends.test')::text),
  ('claim_buyer', public.request_email_claim('rita@friends.test')::text);
RESET ROLE;
SELECT test_support.assert_true(
  (SELECT code IS NOT NULL FROM public.claim_tokens WHERE id = (SELECT value FROM test_support.vars WHERE name = 'claim_given')::uuid),
  'a code is sent for a given email');
SELECT test_support.assert_true(
  (SELECT code IS NULL FROM public.claim_tokens WHERE id = (SELECT value FROM test_support.vars WHERE name = 'claim_buyer')::uuid),
  'no code for the buyer''s email once every ticket bought with it is taken or given');
SELECT test_support.assert_true(
  test_support.person('Uma Friend') IN (SELECT public.app_link_candidates('b0000000-0000-4000-8000-000000000023'))
  AND test_support.person('Uma Friend') NOT IN (SELECT public.app_link_candidates('b0000000-0000-4000-8000-000000000020')),
  'a given ticket matches the given email only');
SELECT test_support.assert_true(
  (SELECT assigned_by = 'b0000000-0000-4000-8000-000000000020' AND assigned_at IS NOT NULL FROM public.attendees WHERE name = 'Uma Friend'),
  'who gave the ticket, and when, is kept');

-- A re-import of the list keeps the given emails.
SET ROLE authenticated;
SELECT test_support.act_org();
SELECT public.import_tickets('friendsfest', $j$[
  {"external_id": "FR-1", "holder_name": "Rita Buyer", "buyer_email": "rita@friends.test", "ticket_type": "Full pass", "order_ref": "FO-1"},
  {"external_id": "FR-2", "holder_name": "Tom Friend", "buyer_email": "rita@friends.test", "ticket_type": "Full pass", "order_ref": "FO-1"},
  {"external_id": "FR-3", "holder_name": "Uma Friend", "buyer_email": "rita@friends.test", "ticket_type": "Battle pass", "order_ref": "FO-1"}
]$j$::jsonb);
SELECT test_support.assert_true(
  (SELECT assigned_email = 'uma2@friends.test' FROM public.attendees WHERE name = 'Uma Friend'),
  'organizers read the given email, and a re-import keeps it');

-- Schema 19: an admin sets, changes or clears it; staff cannot; it links nobody.
SELECT test_support.assert_error(format('SELECT public.organizer_set_assigned_email(%L, %L)', test_support.person('Uma Friend'), 'nope'), '22023', 'bad_email');
SELECT test_support.assert_error(format('SELECT public.organizer_set_assigned_email(%L, %L)', gen_random_uuid(), 'x@friends.test'), '22023', 'attendee_gone');
SELECT test_support.assert_true(
  public.organizer_set_assigned_email(test_support.person('Uma Friend'), ' Uma.Desk@Friends.test ') ->> 'assigned_email' = 'uma.desk@friends.test',
  'an admin changes the given email (cleaned)');
SELECT test_support.assert_true(
  public.organizer_set_assigned_email(test_support.person('Tom Friend'), '') -> 'assigned_email' = 'null'::jsonb
  AND (test_support.person_row('Tom Friend')).user_id = 'b0000000-0000-4000-8000-000000000021',
  'clearing it keeps a friend already in the app linked');
RESET ROLE;
SELECT test_support.assert_true(
  (SELECT assigned_by = 'a0000000-0000-4000-8000-000000000003' AND assigned_at IS NOT NULL FROM public.attendees WHERE name = 'Uma Friend')
  AND (SELECT assigned_by IS NULL AND assigned_at IS NULL FROM public.attendees WHERE name = 'Tom Friend'),
  'an admin change records the admin; a clear forgets who and when');

-- Schema 23: door staff give a friend's ticket (bought with an email that bought another
-- ticket too) to the friend's email, while the friend has no app account; nothing else.
SET ROLE authenticated;
SELECT test_support.act_org();
SELECT public.set_organizer('door@fest.test', 'door');
SELECT public.import_tickets('doorfest', $j$[
  {"external_id": "DF-1", "holder_name": "Vera Buyer", "buyer_email": "vera@door.test", "ticket_type": "Full pass", "order_ref": "DO-1"},
  {"external_id": "DF-2", "holder_name": "Walt Friend", "buyer_email": "vera@door.test", "ticket_type": "Full pass", "order_ref": "DO-1"},
  {"external_id": "DF-3", "holder_name": "Xena Solo", "buyer_email": "xena@door.test", "ticket_type": "Battle pass", "order_ref": "DO-2"}
]$j$::jsonb);
SELECT test_support.act('b0000000-0000-4000-8000-000000000013', false);
SELECT test_support.assert_true(public.my_organizer_role() = 'door', 'door staff');
SELECT test_support.assert_true(
  public.organizer_set_assigned_email(test_support.person('Walt Friend'), ' Walt@Door.test ') ->> 'assigned_email' = 'walt@door.test',
  'the door gives a ticket whose email bought another ticket');
SELECT test_support.assert_true(
  public.organizer_set_assigned_email(test_support.person('Walt Friend'), '') -> 'assigned_email' = 'null'::jsonb,
  'the door clears it again');
SELECT test_support.assert_error(format('SELECT public.organizer_set_assigned_email(%L, %L)', test_support.person('Xena Solo'), 'x@door.test'), '42501', 'ticket_not_shared');
SELECT test_support.assert_error(format('SELECT public.organizer_set_assigned_email(%L, %L)', test_support.person('Tom Friend'), 't@door.test'), '42501', 'already_linked');
SELECT test_support.assert_error(format('SELECT public.organizer_set_assigned_email(%L, %L)', gen_random_uuid(), 'x@door.test'), '22023', 'attendee_gone');
SELECT test_support.assert_error(format('SELECT public.organizer_set_assigned_email(%L, %L)', test_support.person('Walt Friend'), 'nope'), '22023', 'bad_email');
SELECT test_support.act_org();
SELECT public.remove_organizer('door@fest.test');
RESET ROLE;

SELECT 'app friends'' tickets (schema 18) tests passed';
