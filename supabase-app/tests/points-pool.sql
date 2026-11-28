-- The points-pool quiz (schema 35): a signed-in attendee with a LINKED PASS answers a quiz;
-- a CORRECT answer awards TRUSTED points (team-weighted) to their profile — the same
-- points_awards ledger a workshop scan writes to — and locks. A WRONG answer earns nothing
-- and does NOT lock (they can try again). Runs after profile.sql in the same database and
-- reuses Pat Buyer (account b…02, team Piroufae) and the organizer org@fest.test (a…03); it
-- adds its own Eledancer account to exercise the per-team bonus.

-- A linked Eledancer account for the team-bonus case.
INSERT INTO auth.users (id, email, email_confirmed_at, is_anonymous) VALUES
  ('b0000000-0000-4000-8000-0000000000e1', 'ele@fest.test', now(), false);
INSERT INTO public.attendees (name, team, user_id) VALUES
  ('Ellie Eledancer', 'Eledancers', 'b0000000-0000-4000-8000-0000000000e1');

-- The organizer publishes a quiz: the correct option is worth 1 to everyone but 2 to
-- Eledancers; the wrong option is worth 0 (so answering it is "wrong").
SET ROLE authenticated;
SELECT test_support.act('a0000000-0000-4000-8000-000000000003', false);
SELECT public.save_poll_options('quiz1', jsonb_build_array(
  jsonb_build_object('option_id', 'right', 'points', 1, 'label', 'Correct', 'team_points', jsonb_build_object('Eledancers', 2)),
  jsonb_build_object('option_id', 'wrong', 'points', 0, 'label', 'Nope')
));
RESET ROLE;
-- The team-bonus key is stored lower-cased.
SELECT test_support.assert_true(
  (SELECT team_points = '{"eledancers": 2}'::jsonb FROM public.pool_options WHERE poll_id = 'quiz1' AND option_id = 'right'),
  'the per-team bonus is stored lower-cased');

-- Pat (Piroufae) answers wrong first: earns nothing and is NOT locked.
SET ROLE authenticated;
SELECT test_support.act('b0000000-0000-4000-8000-000000000002', false);
SELECT test_support.assert_error($q$SELECT public.answer_poll('quiz1', 'owls')$q$, '22023', 'invalid_option');
DO $$
DECLARE r jsonb := public.answer_poll('quiz1', 'wrong');
BEGIN
  PERFORM test_support.assert_true(
    r ->> 'status' = 'wrong' AND (r ->> 'points')::int = 0,
    'a wrong answer earns nothing: ' || r::text);
END;
$$;
SELECT test_support.assert_true(
  (SELECT count(*) = 0 FROM public.poll_votes WHERE poll_id = 'quiz1'),
  'a wrong answer is not recorded — the attendee can try again');

-- Pat then answers correctly: earns the base 1 (no Eledancer bonus) and locks.
DO $$
DECLARE r jsonb := public.answer_poll('quiz1', 'right');
BEGIN
  PERFORM test_support.assert_true(
    r ->> 'status' = 'correct' AND (r ->> 'points')::int = 1 AND r ->> 'option_id' = 'right' AND (r ->> 'total')::int >= 1,
    'a correct answer awards the base points and reports the new total: ' || r::text);
END;
$$;
-- Answering again is locked: no change, no second award.
DO $$
DECLARE r jsonb := public.answer_poll('quiz1', 'right');
BEGIN
  PERFORM test_support.assert_true(
    r ->> 'status' = 'already' AND r ->> 'option_id' = 'right',
    'a correct answer locks: a second answer changes nothing: ' || r::text);
END;
$$;
RESET ROLE;

-- The Eledancer answering correctly earns the team bonus (2, not 1).
SET ROLE authenticated;
SELECT test_support.act('b0000000-0000-4000-8000-0000000000e1', false);
DO $$
DECLARE r jsonb := public.answer_poll('quiz1', 'right');
BEGIN
  PERFORM test_support.assert_true(
    r ->> 'status' = 'correct' AND (r ->> 'points')::int = 2,
    'an Eledancer earns the per-team bonus: ' || r::text);
END;
$$;
RESET ROLE;

-- Each correct answer is one poll_ref-tagged award of the earned weight — once per attendee.
SELECT test_support.assert_true(
  (SELECT count(*) = 1 FROM public.points_awards w JOIN public.attendees a ON a.id = w.attendee_id
     WHERE a.name = 'Pat Buyer' AND w.poll_ref = 'quiz1' AND w.points = 1)
  AND (SELECT count(*) = 1 FROM public.points_awards w JOIN public.attendees a ON a.id = w.attendee_id
     WHERE a.name = 'Ellie Eledancer' AND w.poll_ref = 'quiz1' AND w.points = 2),
  'each attendee has exactly one pool award of their earned weight');

SELECT 'points pool tests passed';
