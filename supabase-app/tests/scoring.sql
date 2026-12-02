-- Door and score team members, points scored by scanning in a class, and special events
-- (schema 21; the class's scanning time since schema 22), against REAL PostgreSQL. Runs after friends.sql in the same database and
-- reuses the test_support helpers of rls.sql and identity.sql, and the admin org@fest.test.
-- The scan times below are the hours of one festival day (10:00–16:00) that ended a few hours
-- ago: since schema 41 a scan dated more than 12 hours back counts as 12 hours ago, so a fixed
-- calendar date would close every class. `test_support.at('HH:MM')` is that day's HH:MM, with
-- 10:00 fixed once at 8 hours before this run (so 16:00 is 2 hours ago).
SELECT set_config('test_support.anchor', (date_trunc('minute', now()) - interval '8 hours')::text, false);
CREATE FUNCTION test_support.at(hhmm text) RETURNS timestamptz LANGUAGE sql STABLE AS $$
  SELECT current_setting('test_support.anchor')::timestamptz + (hhmm::time - time '10:00');
$$;
GRANT EXECUTE ON FUNCTION test_support.at(text) TO anon, authenticated, service_role;

INSERT INTO auth.users (id, email, email_confirmed_at, is_anonymous) VALUES
  ('b0000000-0000-4000-8000-000000000014', 'score@fest.test', now(), false),
  ('b0000000-0000-4000-8000-000000000015', 'gate@fest.test', now(), false),
  ('b0000000-0000-4000-8000-000000000044', 'both@fest.test', now(), false);
INSERT INTO public.attendees (name, wristband_id) VALUES ('Sam Scored', 'SC0RE001'), ('Tia Twice', 'SC0RE002');
INSERT INTO public.wristband_blocks (wristband_id, reason, attendee_name) VALUES ('SC0RE009', 'lost', 'Old Band');

DO $$
DECLARE
  f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'public.score_class(text,text,text,text,timestamptz,timestamptz,uuid,timestamptz,int,int,int)', 'public.score_event(text,uuid,uuid)', 'public.score_setup()',
    'public.set_class_points(int)', 'public.save_points_event(uuid,text,int,boolean,boolean)', 'public.remove_points_event(uuid)', 'public.is_app_scorer()'
  ] LOOP
    PERFORM test_support.assert_true(NOT has_function_privilege('anon', f, 'EXECUTE') AND has_function_privilege('authenticated', f, 'EXECUTE'), f || ' is for signed-in sessions only');
  END LOOP;
  FOREACH f IN ARRAY ARRAY['public.app_scan_attendee(text)', 'public.app_score_nobody(text)'] LOOP
    PERFORM test_support.assert_true(NOT has_function_privilege('authenticated', f, 'EXECUTE'), f || ' is internal');
  END LOOP;
  PERFORM test_support.assert_true(
    NOT has_table_privilege('authenticated', 'public.points_settings', 'SELECT') AND NOT has_table_privilege('authenticated', 'public.points_events', 'SELECT'),
    'settings and events are read through score_setup() only');
END;
$$;

-- ── Roles ───────────────────────────────────────────────────────────────────
SET ROLE authenticated;
SELECT test_support.act_org();
SELECT test_support.assert_error($q$SELECT public.set_organizer('score@fest.test', 'judge')$q$, '22023', 'bad_role');
SELECT public.set_organizer('Score@Fest.test', 'score');
SELECT public.set_organizer('gate@fest.test', 'door');
SELECT test_support.assert_true(
  (SELECT array_agg(email || ':' || role ORDER BY email) FROM public.organizer_team() WHERE email IN ('score@fest.test', 'gate@fest.test'))
    = ARRAY['gate@fest.test:door', 'score@fest.test:score'],
  'the admin added a door and a score team member');
SELECT test_support.assert_true(public.is_app_scorer() AND public.is_app_staff(), 'an admin scores and runs the door');
SELECT test_support.assert_error($q$SELECT public.set_class_points(0)$q$, '22023', 'bad_points');
SELECT test_support.assert_true(public.set_class_points(15) = 15, 'the admin sets the points per class');
SELECT test_support.assert_true((public.score_setup() ->> 'class_points')::int = 15, 'the scanner reads them');

-- Score: the scanner only.
SELECT test_support.act('b0000000-0000-4000-8000-000000000014', false);
SELECT test_support.assert_true(
  public.my_organizer_role() = 'score' AND public.is_app_scorer() AND NOT public.is_app_staff() AND NOT public.is_app_organizer(),
  'score is score, not door or admin');
SELECT test_support.assert_true(
  (SELECT count(*) = 0 FROM public.attendees) AND (SELECT count(*) = 0 FROM public.tickets) AND (SELECT count(*) = 0 FROM public.points_awards)
  AND (SELECT count(*) = 0 FROM public.wristband_codes) AND (SELECT count(*) = 0 FROM public.wristband_blocks),
  'score reads no list');
SELECT test_support.assert_error(format('SELECT public.assign_wristband(%L, %L)', test_support.person('Tia Twice'), 'SC0RE003'), '42501', 'organizers only');
SELECT test_support.assert_error(format('SELECT public.award_points(%L, 1)', test_support.person('Tia Twice')), '42501', 'organizers only');
SELECT test_support.assert_error($q$SELECT public.set_class_points(5)$q$, '42501', 'organizers only');
SELECT test_support.assert_error($q$SELECT public.save_points_event(NULL, 'Battle', 10)$q$, '42501', 'organizers only');
SELECT test_support.assert_true(public.score_setup() = '{"class_points": 15, "events": []}'::jsonb, 'score sees the points per class, no events');

-- Door: no scanner.
SELECT test_support.act('b0000000-0000-4000-8000-000000000015', false);
SELECT test_support.assert_true(public.is_app_staff() AND NOT public.is_app_scorer(), 'door is not score');
SELECT test_support.assert_error($q$SELECT public.score_setup()$q$, '42501', 'scorers only');
SELECT test_support.assert_error(
  $q$SELECT public.score_class('SC0RE001', 'sched/s1', 'Room A', 'Bachata 1', test_support.at('10:00'), test_support.at('11:00'))$q$, '42501', 'scorers only');

-- Door + Score (schema 29): the entrance and the scanner, never an admin.
SELECT test_support.act_org();
SELECT public.set_organizer('both@fest.test', 'door_score');
SELECT test_support.act('b0000000-0000-4000-8000-000000000044', false);
SELECT test_support.assert_true(
  public.my_organizer_role() = 'door_score' AND public.is_app_staff() AND public.is_app_scorer() AND NOT public.is_app_organizer(),
  'door + score is door and score, not admin');
SELECT test_support.assert_true((SELECT count(*) > 0 FROM public.attendees), 'door + score reads the entrance list');
SELECT test_support.assert_true(public.score_setup() = '{"class_points": 15, "events": []}'::jsonb, 'door + score sees the points per class, no events');
SELECT test_support.assert_error(format('SELECT public.award_points(%L, 1)', test_support.person('Tia Twice')), '42501', 'organizers only');
SELECT test_support.assert_error($q$SELECT public.set_class_points(5)$q$, '42501', 'organizers only');
SELECT test_support.assert_error($q$SELECT public.save_points_event(NULL, 'Battle', 10)$q$, '42501', 'organizers only');
SELECT test_support.assert_error($q$SELECT public.set_organizer('x@fest.test', 'door')$q$, '42501', 'organizers only');
SELECT test_support.act_org();
SELECT public.remove_organizer('both@fest.test');

-- ── A class: once per person, one room at a time ────────────────────────────
SELECT test_support.act('b0000000-0000-4000-8000-000000000014', false);
SELECT test_support.assert_error(
  $q$SELECT public.score_class('SC0RE001', 'sched/s1', 'Room A', 'Bachata 1', test_support.at('11:00'), test_support.at('10:00'))$q$, '22023', 'bad_class');
SELECT test_support.assert_error(
  $q$SELECT public.score_class('SC0RE001', 'no slash', 'Room A', 'Bachata 1', test_support.at('10:00'), test_support.at('11:00'))$q$, '22023', 'bad_class');
SELECT test_support.assert_error(
  $q$SELECT public.score_class('SC0RE001', 'sched/s1', '  ', 'Bachata 1', test_support.at('10:00'), test_support.at('11:00'))$q$, '22023', 'bad_class');
DO $$
DECLARE
  r jsonb;
BEGIN
  r := public.score_class('sc0re001', 'sched/s1', 'Room A', 'Bachata 1', test_support.at('10:00'), test_support.at('11:00'), 'c0000000-0000-4000-8000-000000000001', test_support.at('10:05'));
  PERFORM test_support.assert_true(r = '{"status": "scored", "name": "Sam Scored", "team": null, "points": 15, "total": 15}'::jsonb, 'a scan gives the class points: ' || r::text);
  r := public.score_class('SC0RE001', 'sched/s1', 'Room A', 'Bachata 1', test_support.at('10:00'), test_support.at('11:00'), 'c0000000-0000-4000-8000-000000000001', test_support.at('10:05'));
  PERFORM test_support.assert_true(r ->> 'status' = 'scored' AND (r ->> 'total')::int = 15, 'the same scan sent again counts once: ' || r::text);
  r := public.score_class('SC0RE001', 'sched/s1', 'Room A', 'Bachata 1', test_support.at('10:00'), test_support.at('11:00'), 'c0000000-0000-4000-8000-000000000002', test_support.at('10:05'));
  PERFORM test_support.assert_true(r ->> 'status' = 'already' AND (r ->> 'points')::int = 0 AND (r ->> 'total')::int = 15, 'a second scan in the class gives nothing: ' || r::text);
  r := public.score_class('SC0RE001', 'sched/s2', 'Room B', 'Salsa 1', test_support.at('10:30'), test_support.at('11:30'), 'c0000000-0000-4000-8000-000000000003', test_support.at('10:35'));
  PERFORM test_support.assert_true(r ->> 'status' = 'busy' AND r ->> 'room' = 'Room A' AND r ->> 'reason' = 'Room A · Bachata 1' AND (r ->> 'total')::int = 15,
    'another room at the same time gives nothing and says where: ' || r::text);
  r := public.score_class('SC0RE001', 'sched/s3', 'Room A', 'Bachata 2', test_support.at('11:00'), test_support.at('12:00'), 'c0000000-0000-4000-8000-000000000004', test_support.at('11:05'));
  PERFORM test_support.assert_true(r ->> 'status' = 'scored' AND (r ->> 'total')::int = 30, 'the next class scores again: ' || r::text);
  r := public.score_class((SELECT ref FROM test_support.person_row('Sam Scored')), 'sched/s4', 'Room B', 'Salsa 2', test_support.at('13:00'), test_support.at('14:00'), 'c0000000-0000-4000-8000-000000000005', test_support.at('13:05'));
  PERFORM test_support.assert_true(r ->> 'status' = 'scored' AND (r ->> 'total')::int = 45, 'a desk code scores too: ' || r::text);
  r := public.score_class('SC0RE002', 'sched/s2', 'Room B', 'Salsa 1', test_support.at('10:30'), test_support.at('11:30'), 'c0000000-0000-4000-8000-000000000006', test_support.at('10:35'));
  PERFORM test_support.assert_true(r ->> 'status' = 'scored' AND r ->> 'name' = 'Tia Twice', 'someone else scores in the other room: ' || r::text);
  r := public.score_class('SC0RE00Z', 'sched/s1', 'Room A', 'Bachata 1', test_support.at('10:00'), test_support.at('11:00'), 'c0000000-0000-4000-8000-000000000007', test_support.at('10:05'));
  PERFORM test_support.assert_true(r = '{"status": "unknown"}'::jsonb, 'a band no one wears: ' || r::text);
  r := public.score_class('not a code', 'sched/s1', 'Room A', 'Bachata 1', test_support.at('10:00'), test_support.at('11:00'), NULL, test_support.at('10:05'));
  PERFORM test_support.assert_true(r = '{"status": "unknown"}'::jsonb, 'anything else: ' || r::text);
  r := public.score_class('SC0RE009', 'sched/s1', 'Room A', 'Bachata 1', test_support.at('10:00'), test_support.at('11:00'), NULL, test_support.at('10:05'));
  PERFORM test_support.assert_true(r = '{"status": "blocked"}'::jsonb, 'a lost band: ' || r::text);
  -- Schema 22: only from 20 minutes before the class starts to 20 minutes after.
  r := public.score_class('SC0RE002', 'sched/s5', 'Room A', 'Kizomba', test_support.at('15:00'), test_support.at('16:00'), 'c0000000-0000-4000-8000-000000000011', test_support.at('14:39'));
  PERFORM test_support.assert_true(r ->> 'status' = 'closed' AND r ->> 'name' = 'Tia Twice' AND (r ->> 'points')::int = 0, 'too early: ' || r::text);
  r := public.score_class('SC0RE002', 'sched/s5', 'Room A', 'Kizomba', test_support.at('15:00'), test_support.at('16:00'), 'c0000000-0000-4000-8000-000000000012', test_support.at('15:21'));
  PERFORM test_support.assert_true(r ->> 'status' = 'closed', 'too late: ' || r::text);
  r := public.score_class('SC0RE002', 'sched/s5', 'Room A', 'Kizomba', test_support.at('15:00'), test_support.at('16:00'), 'c0000000-0000-4000-8000-000000000013');
  PERFORM test_support.assert_true(r ->> 'status' = 'closed', 'scanned now, long after the class: ' || r::text);
  r := public.score_class('SC0RE002', 'sched/s6', 'Room A', 'Future class', now() + interval '10 minutes', now() + interval '70 minutes', 'c0000000-0000-4000-8000-000000000014', now() + interval '1 day');
  PERFORM test_support.assert_true(r ->> 'status' = 'scored', 'a phone clock ahead reads as now, 10 minutes before the class: ' || r::text);
  r := public.score_class('SC0RE002', 'sched/s5', 'Room A', 'Kizomba', test_support.at('15:00'), test_support.at('16:00'), 'c0000000-0000-4000-8000-000000000015', test_support.at('14:40'));
  PERFORM test_support.assert_true(r ->> 'status' = 'scored', 'exactly 20 minutes before: ' || r::text);
END;
$$;
-- Schema 41: the amount, window and time the scanner sends are bounded.
DO $$
DECLARE
  r jsonb;
BEGIN
  -- A session's own amount is capped at the festival's maximum (default 50).
  r := public.score_class('SC0RE002', 'sched/b1', 'Room C', 'Bounded', test_support.at('16:10'), test_support.at('16:40'),
    'c0000000-0000-4000-8000-000000000041', test_support.at('16:12'), 1000);
  PERFORM test_support.assert_true(r ->> 'status' = 'scored' AND (r ->> 'points')::int = 50, 'a session amount is capped at 50: ' || r::text);
  -- A party's closing scan (window 0 before, 120 after) is inside the bounds.
  r := public.score_class('SC0RE002', 'sched/b2:close', 'Room C', 'Party · closing', test_support.at('16:45'), test_support.at('16:55'),
    'c0000000-0000-4000-8000-000000000042', test_support.at('17:30'), 2, 0, 120);
  PERFORM test_support.assert_true(r ->> 'status' = 'scored' AND (r ->> 'points')::int = 2, 'a party closing scan still scores: ' || r::text);
  -- A scan dated two days back counts as 12 hours ago: a made-up class back then is closed.
  r := public.score_class('SC0RE002', 'sched/b3', 'Room C', 'Backdated', now() - interval '2 days', now() - interval '2 days' + interval '1 hour',
    'c0000000-0000-4000-8000-000000000043', now() - interval '2 days' + interval '5 minutes', 10);
  PERFORM test_support.assert_true(r ->> 'status' = 'closed' AND (r ->> 'points')::int = 0, 'a backdated scan is closed: ' || r::text);
END;
$$;
SELECT test_support.assert_error(
  $q$SELECT public.score_class('SC0RE002', 'sched/b4', 'Room C', 'Wide', test_support.at('16:10'), test_support.at('16:40'), NULL, test_support.at('16:12'), NULL, 181, 20)$q$,
  '22023', 'bad_window');
SELECT test_support.assert_error(
  $q$SELECT public.score_class('SC0RE002', 'sched/b5', 'Room C', 'Blink', test_support.at('16:10'), test_support.at('16:14'), NULL, test_support.at('16:12'))$q$,
  '22023', 'bad_class');
RESET ROLE;
-- The maximum is the festival's to raise (1..1000).
UPDATE public.points_settings SET class_points_max = 200;
SELECT test_support.assert_error($q$UPDATE public.points_settings SET class_points_max = 1001$q$, '23514', NULL);
SET ROLE authenticated;
SELECT test_support.act('b0000000-0000-4000-8000-000000000014', false);
DO $$
DECLARE
  r jsonb := public.score_class('SC0RE002', 'sched/b6', 'Room C', 'Raised', test_support.at('17:00'), test_support.at('17:20'),
    'c0000000-0000-4000-8000-000000000044', test_support.at('17:05'), 150);
BEGIN
  PERFORM test_support.assert_true(r ->> 'status' = 'scored' AND (r ->> 'points')::int = 150, 'a raised maximum allows more: ' || r::text);
END;
$$;
RESET ROLE;
UPDATE public.points_settings SET class_points_max = 50;
-- Remove these awards so the totals below are unchanged.
DELETE FROM public.points_awards WHERE client_ref IN
  ('c0000000-0000-4000-8000-000000000041', 'c0000000-0000-4000-8000-000000000042', 'c0000000-0000-4000-8000-000000000044');
SET ROLE authenticated;
SELECT test_support.act('b0000000-0000-4000-8000-000000000014', false);
SELECT test_support.assert_error($q$SELECT public.score_event('SC0RE001', gen_random_uuid())$q$, '42501', 'organizers only');
RESET ROLE;
SELECT test_support.assert_true(
  (SELECT count(*) = 3 FROM public.points_awards WHERE kind = 'class' AND attendee_id = test_support.person('Sam Scored'))
  AND (SELECT count(*) = 1 FROM public.points_awards WHERE client_ref = 'c0000000-0000-4000-8000-000000000001'),
  'three classes saved for Sam, the repeated scan once');
SELECT test_support.assert_error(
  format($q$INSERT INTO public.points_awards (attendee_id, points, kind) VALUES (%L, 5, 'class')$q$, test_support.person('Tia Twice')), '23514', NULL);

-- ── Special events (admins) ─────────────────────────────────────────────────
SET ROLE authenticated;
SELECT test_support.act_org();
SELECT test_support.assert_error($q$SELECT public.save_points_event(NULL, '  ', 10)$q$, '22023', 'bad_name');
SELECT test_support.assert_error($q$SELECT public.save_points_event(NULL, 'Battle', 0)$q$, '22023', 'bad_points');
INSERT INTO test_support.vars VALUES ('battle', public.save_points_event(NULL, '  Friday   battle ', 50) ->> 'id');
SELECT test_support.assert_error($q$SELECT public.save_points_event(NULL, 'friday battle', 20)$q$, '23505', 'event_exists');
SELECT test_support.assert_error($q$SELECT public.save_points_event(gen_random_uuid(), 'Ghost', 20)$q$, '22023', 'event_gone');
SELECT test_support.assert_true(
  public.score_setup() -> 'events' = jsonb_build_array(jsonb_build_object('id', (SELECT value FROM test_support.vars WHERE name = 'battle'), 'name', 'Friday battle', 'points', 50, 'repeatable', false, 'score_allowed', false)),
  'the admin sees the events');
DO $$
DECLARE
  battle uuid := (SELECT value FROM test_support.vars WHERE name = 'battle');
  r jsonb;
BEGIN
  r := public.score_event('SC0RE001', battle, 'e0000000-0000-4000-8000-000000000001');
  PERFORM test_support.assert_true(r ->> 'status' = 'scored' AND (r ->> 'points')::int = 50 AND (r ->> 'total')::int = 95, 'an event gives its points: ' || r::text);
  r := public.score_event('SC0RE001', battle, 'e0000000-0000-4000-8000-000000000002');
  PERFORM test_support.assert_true(r ->> 'status' = 'already' AND (r ->> 'total')::int = 95, 'once per person: ' || r::text);
  PERFORM test_support.assert_true(public.score_event('SC0RE009', battle) = '{"status": "blocked"}'::jsonb, 'a lost band scores nothing');
  PERFORM test_support.assert_true((public.save_points_event(battle, 'Friday battle', 60) ->> 'points')::int = 60, 'the admin changes an event');
  -- Undo (delete the award), then the person can score again.
  DELETE FROM public.points_awards WHERE client_ref = 'e0000000-0000-4000-8000-000000000001';
  r := public.score_event('SC0RE001', battle, 'e0000000-0000-4000-8000-000000000003');
  PERFORM test_support.assert_true(r ->> 'status' = 'scored' AND (r ->> 'points')::int = 60 AND (r ->> 'total')::int = 105, 'after an undo it scores again: ' || r::text);
  DELETE FROM public.points_awards WHERE client_ref = 'c0000000-0000-4000-8000-000000000001';
  r := public.score_class('SC0RE001', 'sched/s1', 'Room A', 'Bachata 1', test_support.at('10:00'), test_support.at('11:00'), 'c0000000-0000-4000-8000-000000000008', test_support.at('10:05'));
  PERFORM test_support.assert_true(r ->> 'status' = 'scored' AND (r ->> 'points')::int = 15, 'an undone class scores again (admins scan classes too): ' || r::text);
END;
$$;
SELECT test_support.assert_error(format('SELECT public.remove_points_event(%L)', (SELECT value FROM test_support.vars WHERE name = 'battle')), '23503', 'event_has_points');
SELECT public.remove_points_event((public.save_points_event(NULL, 'Saturday battle', 30) ->> 'id')::uuid);
SELECT test_support.assert_true(jsonb_array_length(public.score_setup() -> 'events') = 1, 'an event without points is removed');
-- A repeatable event (schema 28): the same person scores it every scan; a retry still counts once.
DO $$
DECLARE
  rep uuid := (public.save_points_event(NULL, 'Winning a Battle', 5, true) ->> 'id')::uuid;
  r jsonb;
  t0 int;
BEGIN
  PERFORM test_support.assert_true(
    (SELECT e ->> 'repeatable' FROM jsonb_array_elements(public.score_setup() -> 'events') e WHERE e ->> 'id' = rep::text) = 'true',
    'a repeatable event is marked repeatable');
  r := public.score_event('SC0RE002', rep, 'd0000000-0000-4000-8000-000000000001');
  PERFORM test_support.assert_true(r ->> 'status' = 'scored' AND (r ->> 'points')::int = 5, 'a repeatable event scores: ' || r::text);
  t0 := (r ->> 'total')::int;
  r := public.score_event('SC0RE002', rep, 'd0000000-0000-4000-8000-000000000002');
  PERFORM test_support.assert_true(r ->> 'status' = 'scored' AND (r ->> 'points')::int = 5 AND (r ->> 'total')::int = t0 + 5, 'a repeatable event scores again for the same person: ' || r::text);
  r := public.score_event('SC0RE002', rep, 'd0000000-0000-4000-8000-000000000002');
  PERFORM test_support.assert_true(r ->> 'status' = 'scored' AND (r ->> 'total')::int = t0 + 5, 'the same client_ref does not double-score a repeatable event: ' || r::text);
  -- Leave the event list as the assertions above expect (remove_points_event needs no awards).
  DELETE FROM public.points_awards WHERE event_id = rep;
  PERFORM public.remove_points_event(rep);
END;
$$;
-- A score-allowed event (schema 32): the score team gives its points too, not admins alone.
SELECT test_support.act_org();
INSERT INTO test_support.vars VALUES ('open', public.save_points_event(NULL, 'Open Battle', 7, false, true) ->> 'id');
SELECT test_support.assert_true(
  (SELECT (e ->> 'score_allowed')::boolean FROM jsonb_array_elements(public.score_setup() -> 'events') e WHERE e ->> 'id' = (SELECT value FROM test_support.vars WHERE name = 'open')),
  'the admin marks an event score-allowed');
-- The score team member sees only the score-allowed event, scores it, is refused the admin-only one.
SELECT test_support.act('b0000000-0000-4000-8000-000000000014', false);
SELECT test_support.assert_true(
  (SELECT array_agg(e ->> 'name') FROM jsonb_array_elements(public.score_setup() -> 'events') e) = ARRAY['Open Battle'],
  'the score team sees only score-allowed events (never Friday battle)');
SELECT test_support.assert_error(
  format($q$SELECT public.score_event('SC0RE001', %L)$q$, (SELECT value FROM test_support.vars WHERE name = 'battle')), '42501', 'organizers only');
SELECT test_support.assert_error($q$SELECT public.score_event('SC0RE001', gen_random_uuid())$q$, '42501', 'organizers only');
DO $$
DECLARE
  open_id uuid := (SELECT value FROM test_support.vars WHERE name = 'open')::uuid;
  r jsonb;
BEGIN
  r := public.score_event('SC0RE002', open_id, 'a1000000-0000-4000-8000-000000000001');
  PERFORM test_support.assert_true(r ->> 'status' = 'scored' AND (r ->> 'points')::int = 7, 'the score team gives a score-allowed event: ' || r::text);
END;
$$;
-- Clean up: delete its award and remove it, so the totals below are unchanged.
SELECT test_support.act_org();
DELETE FROM public.points_awards WHERE event_id = (SELECT value FROM test_support.vars WHERE name = 'open')::uuid;
SELECT public.remove_points_event((SELECT value FROM test_support.vars WHERE name = 'open')::uuid);

-- Hand-given points stay as they were.
SELECT test_support.assert_true(public.award_points(test_support.person('Tia Twice'), 3, 'Helped') = 48, 'manual awards still add');
RESET ROLE;
SELECT test_support.assert_true((SELECT kind = 'manual' FROM public.points_awards WHERE reason = 'Helped'), 'a hand-given award is manual');

-- ── Team WhatsApp groups (schema 24): admins set them; a person sees only their own ──
DO $$
DECLARE
  f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['public.set_team_group(text,text[],text)', 'public.team_groups()'] LOOP
    PERFORM test_support.assert_true(NOT has_function_privilege('anon', f, 'EXECUTE') AND has_function_privilege('authenticated', f, 'EXECUTE'), f || ' is for signed-in sessions only');
  END LOOP;
  PERFORM test_support.assert_true(NOT has_table_privilege('authenticated', 'public.team_groups', 'SELECT') AND NOT has_table_privilege('anon', 'public.team_groups', 'SELECT'),
    'the links are read through the pass and team_groups() only');
END;
$$;
UPDATE public.attendees SET team = ' blue HOUSE ' WHERE id = test_support.person('Pat Buyer');
SET ROLE authenticated;
SELECT test_support.act('b0000000-0000-4000-8000-000000000002', false);
SELECT test_support.assert_true(public.my_festival_pass() -> 'pass' -> 'team_group_url' = 'null'::jsonb, 'no link yet: null');
SELECT test_support.assert_error($q$SELECT public.set_team_group('blue', ARRAY['Blue House'], 'https://chat.whatsapp.com/AbCdEfGhIj123')$q$, '42501', 'organizers only');
SELECT test_support.assert_error($q$SELECT public.team_groups()$q$, '42501', 'organizers only');
SELECT test_support.assert_denied($q$SELECT * FROM public.team_groups$q$);
SELECT test_support.act('b0000000-0000-4000-8000-000000000014', false);
SELECT test_support.assert_error($q$SELECT public.set_team_group('blue', ARRAY['Blue House'], 'https://chat.whatsapp.com/AbCdEfGhIj123')$q$, '42501', 'organizers only');
SELECT test_support.act_org();
SELECT test_support.assert_error($q$SELECT public.set_team_group('blue', ARRAY['Blue House'], 'https://evil.test/chat.whatsapp.com/AbCdEfGhIj123')$q$, '22023', 'bad_group_link');
SELECT test_support.assert_error($q$SELECT public.set_team_group('blue', ARRAY['Blue House'], 'javascript:alert(1)')$q$, '22023', 'bad_group_link');
SELECT test_support.assert_error($q$SELECT public.set_team_group(' ', ARRAY['Blue House'], 'https://chat.whatsapp.com/AbCdEfGhIj123')$q$, '22023', 'bad_team');
SELECT test_support.assert_true(
  public.set_team_group('blue', ARRAY['Blue House', 'The Blue House'], ' https://chat.whatsapp.com/AbCdEfGhIj123?mode=ems_copy_t ')
    = '{"team_id": "blue", "url": "https://chat.whatsapp.com/AbCdEfGhIj123"}'::jsonb,
  'the admin saves the invite without its query string');
SELECT public.set_team_group('red', ARRAY['Red House'], 'https://chat.whatsapp.com/invite/ZyXwVuTsRq987');
SELECT test_support.assert_true(jsonb_array_length(public.team_groups()) = 2, 'the admin lists the links');
SELECT test_support.act('b0000000-0000-4000-8000-000000000002', false);
SELECT test_support.assert_true(public.my_festival_pass() -> 'pass' ->> 'team_group_url' = 'https://chat.whatsapp.com/AbCdEfGhIj123',
  'the person sees their own team group (team name matched trimmed, any case)');
SELECT test_support.assert_true(position('ZyXwVuTsRq987' in public.my_festival_pass()::text) = 0, 'never another team''s group');
SELECT test_support.act_org();
SELECT public.set_team_group('blue', ARRAY['Blue House'], '');
SELECT test_support.assert_true(jsonb_array_length(public.team_groups()) = 1, 'an empty link clears it');
SELECT test_support.act('b0000000-0000-4000-8000-000000000002', false);
SELECT test_support.assert_true(public.my_festival_pass() -> 'pass' -> 'team_group_url' = 'null'::jsonb, 'a cleared link is gone from the pass');

-- ── Team points (schema 27): admins add points to a team's scoreboard ────────
DO $$
DECLARE
  f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'public.adjust_team_score(text,int,text,uuid)', 'public.team_points_setup()',
    'public.save_team_preset(uuid,text,int)', 'public.remove_team_preset(uuid)'
  ] LOOP
    PERFORM test_support.assert_true(NOT has_function_privilege('anon', f, 'EXECUTE') AND has_function_privilege('authenticated', f, 'EXECUTE'), f || ' is for signed-in sessions only');
  END LOOP;
  PERFORM test_support.assert_true(
    NOT has_table_privilege('authenticated', 'public.team_points_presets', 'SELECT') AND NOT has_table_privilege('authenticated', 'public.team_points_awards', 'SELECT'),
    'team points are read through team_points_setup() only');
END;
$$;

SET ROLE authenticated;
SELECT test_support.act_org();
-- Validation.
SELECT test_support.assert_error($q$SELECT public.adjust_team_score('  ', 5, NULL, NULL)$q$, '22023', 'bad_team');
SELECT test_support.assert_error($q$SELECT public.adjust_team_score('reds', 0, NULL, NULL)$q$, '22023', 'bad_points');
SELECT test_support.assert_error($q$SELECT public.adjust_team_score('reds', 1001, NULL, NULL)$q$, '22023', 'bad_points');
-- The first add creates the team's scoreboard row, the next ones move the running total.
SELECT test_support.assert_true(
  public.adjust_team_score('reds', 10, 'Floor points', NULL) = '{"team_id": "reds", "points": 10, "total": 10}'::jsonb,
  'the first add creates the team at its points');
SELECT test_support.assert_true(public.adjust_team_score('reds', 5, NULL, NULL) -> 'total' = '15'::jsonb, 'the next add increments the total');
SELECT test_support.assert_true(public.adjust_team_score('reds', -3, NULL, NULL) -> 'total' = '12'::jsonb, 'a negative amount subtracts');
-- Idempotent on client_ref: the same add sent twice counts once.
SELECT public.adjust_team_score('blues', 7, NULL, '11111111-1111-4111-8111-111111111111');
SELECT test_support.assert_true(
  public.adjust_team_score('blues', 7, NULL, '11111111-1111-4111-8111-111111111111') -> 'total' = '7'::jsonb,
  'the same client_ref does not add twice');
-- The running total may not leave the scoreboard bounds (±1e9).
UPDATE public.live_scores SET points = 1000000000 WHERE team_id = 'reds';
SELECT test_support.assert_error($q$SELECT public.adjust_team_score('reds', 5, NULL, NULL)$q$, '22023', 'score_out_of_bounds');
-- Presets (the quick buttons): unique name, listed, removable.
SELECT test_support.assert_true(public.save_team_preset(NULL, 'Winning a Battle', 2) ? 'id', 'the admin adds a preset');
SELECT test_support.assert_error($q$SELECT public.save_team_preset(NULL, 'winning a battle', 3)$q$, '23505', 'preset_exists');
SELECT test_support.assert_true(
  (public.team_points_setup() -> 'presets' -> 0 ->> 'name') = 'Winning a Battle', 'team_points_setup lists the preset');
SELECT test_support.assert_true(
  jsonb_array_length(public.team_points_setup() -> 'teams') >= 2, 'team_points_setup lists the teams with points');
DO $$
DECLARE
  pid uuid := (public.team_points_setup() -> 'presets' -> 0 ->> 'id')::uuid;
BEGIN
  PERFORM public.remove_team_preset(pid);
  IF jsonb_array_length(public.team_points_setup() -> 'presets') <> 0 THEN
    RAISE EXCEPTION 'the preset was not removed';
  END IF;
END;
$$;
-- A scorer (not an organizer) is refused every team-points call.
SELECT test_support.act('b0000000-0000-4000-8000-000000000014', false);
SELECT test_support.assert_error($q$SELECT public.adjust_team_score('reds', 5, NULL, NULL)$q$, '42501', 'organizers only');
SELECT test_support.assert_error($q$SELECT public.team_points_setup()$q$, '42501', 'organizers only');
SELECT test_support.assert_error($q$SELECT public.save_team_preset(NULL, 'x', 1)$q$, '42501', 'organizers only');
-- Leave the shared scoreboard as the earlier tests left it (rerun.sql expects only their two rows).
SELECT test_support.act_org();
DELETE FROM public.live_scores WHERE team_id IN ('reds', 'blues');
RESET ROLE;

-- ── A team's score includes its members' points (schema 34) ─────────────────
DO $$
BEGIN
  PERFORM test_support.assert_true(
    has_function_privilege('anon', 'public.team_member_points()', 'EXECUTE')
    AND has_function_privilege('authenticated', 'public.team_member_points()', 'EXECUTE'),
    'anyone reads the members'' points, like the public scoreboard');
  PERFORM test_support.assert_true(
    NOT has_function_privilege('anon', 'public.app_stamp_live_scores()', 'EXECUTE')
    AND NOT has_function_privilege('authenticated', 'public.app_stamp_live_scores()', 'EXECUTE')
    AND NOT has_function_privilege('authenticated', 'public.app_live_scores_meta_forward()', 'EXECUTE'),
    'the trigger functions are not callable');
END;
$$;
INSERT INTO public.attendees (name, team) VALUES
  ('Mia Member', 'Green House'), ('Max Member', ' green HOUSE '), ('Noa Nobody', NULL), ('Eve Empty', '  ');
INSERT INTO public.live_scores_meta (id, updated_at) VALUES (1, now() - interval '1 hour')
  ON CONFLICT (id) DO UPDATE SET updated_at = excluded.updated_at;
CREATE TEMP TABLE stamp AS SELECT updated_at AS at FROM public.live_scores_meta WHERE id = 1;
GRANT SELECT, UPDATE ON stamp TO PUBLIC;
-- Awards to people with a team add up per lower-cased, trimmed team name; no team counts for nobody.
INSERT INTO public.points_awards (attendee_id, points, reason) VALUES
  (test_support.person('Mia Member'), 5, 'Class'), (test_support.person('Max Member'), 3, 'Class'),
  (test_support.person('Noa Nobody'), 9, 'Class'), (test_support.person('Eve Empty'), 9, 'Class');
SELECT test_support.assert_true((public.team_member_points() -> 'green house')::int = 8 AND NOT (public.team_member_points() ? ''),
  'the members'' points add up per team name: ' || public.team_member_points()::text);
SELECT test_support.assert_true((SELECT updated_at > (SELECT at FROM stamp) FROM public.live_scores_meta WHERE id = 1),
  'a new award stamps the scoreboard time');
UPDATE stamp SET at = (SELECT updated_at FROM public.live_scores_meta WHERE id = 1);
-- A person changing team moves their points, and stamps the time.
UPDATE public.attendees SET team = 'Red House' WHERE id = test_support.person('Max Member');
SELECT test_support.assert_true((public.team_member_points() -> 'green house')::int = 5 AND (public.team_member_points() -> 'red house')::int = 3,
  'a team change moves the person''s points: ' || public.team_member_points()::text);
SELECT test_support.assert_true((SELECT updated_at > (SELECT at FROM stamp) FROM public.live_scores_meta WHERE id = 1),
  'a team change stamps the scoreboard time');
UPDATE stamp SET at = (SELECT updated_at FROM public.live_scores_meta WHERE id = 1);
-- A removed award leaves the sum (a team at 0 is left out) and stamps the time.
DELETE FROM public.points_awards WHERE attendee_id = test_support.person('Max Member');
SELECT test_support.assert_true(NOT (public.team_member_points() ? 'red house'), 'a removed award leaves the team''s sum');
SELECT test_support.assert_true((SELECT updated_at > (SELECT at FROM stamp) FROM public.live_scores_meta WHERE id = 1),
  'a removed award stamps the scoreboard time');
UPDATE stamp SET at = (SELECT updated_at FROM public.live_scores_meta WHERE id = 1);
-- The scoreboard time never goes back.
UPDATE public.live_scores_meta SET updated_at = now() - interval '1 day' WHERE id = 1;
SELECT test_support.assert_true((SELECT updated_at > (SELECT at FROM stamp) FROM public.live_scores_meta WHERE id = 1),
  'the scoreboard time only moves forward');
-- Anyone reads the sums; the admin's team points screen gets them too.
SET ROLE anon;
SELECT test_support.assert_true((public.team_member_points() -> 'green house')::int = 5, 'anon reads the members'' points');
RESET ROLE;
SET ROLE authenticated;
SELECT test_support.act_org();
SELECT test_support.assert_true((public.team_points_setup() -> 'members' -> 'green house')::int = 5, 'team_points_setup returns the members'' points');
RESET ROLE;
DELETE FROM public.attendees WHERE name IN ('Mia Member', 'Max Member', 'Noa Nobody', 'Eve Empty');
DROP TABLE stamp;

SELECT 'app door + score roles (schema 21), team groups (schema 24), team points (schema 27) and members'' points (schema 34) tests passed';
