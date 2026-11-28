-- The points-pool quiz (schemas 35–36): a signed-in attendee with a LINKED PASS answers a
-- quiz ONCE. A CORRECT answer awards TRUSTED, team-weighted points to their profile — the
-- same points_awards ledger a workshop scan writes to. A WRONG answer earns nothing. Either
-- way the first answer locks the question (schema 36). Runs last in the app suite and reuses
-- Pat Buyer (account b…02, team Piroufae, linked to a pass) and the organizer org@fest.test
-- (a…03); it adds its own Eledancer and no-team accounts.

INSERT INTO auth.users (id, email, email_confirmed_at, is_anonymous) VALUES
  ('b0000000-0000-4000-8000-0000000000e1', 'ele@fest.test', now(), false),
  ('b0000000-0000-4000-8000-0000000000e2', 'solo@fest.test', now(), false);
INSERT INTO public.attendees (name, team, user_id) VALUES
  ('Ellie Eledancer', 'Eledancers', 'b0000000-0000-4000-8000-0000000000e1'),
  ('Sol Solo', NULL, 'b0000000-0000-4000-8000-0000000000e2');

-- The organizer publishes a quiz: the correct option is worth 1 to everyone but 2 to
-- Eledancers; the wrong option is worth 0.
SET ROLE authenticated;
SELECT test_support.act('a0000000-0000-4000-8000-000000000003', false);
SELECT public.save_poll_options('quiz1', jsonb_build_array(
  jsonb_build_object('option_id', 'right', 'points', 1, 'label', 'Correct', 'team_points', jsonb_build_object('Eledancers', 2)),
  jsonb_build_object('option_id', 'wrong', 'points', 0, 'label', 'Nope')
));
RESET ROLE;
SELECT test_support.assert_true(
  (SELECT team_points = '{"eledancers": 2}'::jsonb FROM public.pool_options WHERE poll_id = 'quiz1' AND option_id = 'right'),
  'the per-team bonus is stored lower-cased');

-- Pat (Piroufae) answers wrong: nothing earned, and the question is now LOCKED.
SET ROLE authenticated;
SELECT test_support.act('b0000000-0000-4000-8000-000000000002', false);
SELECT test_support.assert_error($q$SELECT public.answer_poll('quiz1', 'owls')$q$, '22023', 'invalid_option');
DO $$
DECLARE r jsonb := public.answer_poll('quiz1', 'wrong');
BEGIN
  PERFORM test_support.assert_true(
    r ->> 'status' = 'wrong' AND (r ->> 'points')::int = 0 AND (r ->> 'correct')::boolean = false,
    'a wrong answer earns nothing: ' || r::text);
END;
$$;
-- No second chance: picking the right option now returns the locked wrong answer.
DO $$
DECLARE r jsonb := public.answer_poll('quiz1', 'right');
BEGIN
  PERFORM test_support.assert_true(
    r ->> 'status' = 'already' AND r ->> 'option_id' = 'wrong' AND (r ->> 'correct')::boolean = false AND (r ->> 'points')::int = 0,
    'a wrong answer locks the question: ' || r::text);
END;
$$;
-- The attendee reads their own locked answer and whether it was right.
SELECT test_support.assert_true(
  (SELECT option_id = 'wrong' AND correct = false FROM public.poll_votes WHERE poll_id = 'quiz1'),
  'the account reads its locked wrong answer');
RESET ROLE;

-- A no-team attendee answers correctly: the base 1 point, then locked.
SET ROLE authenticated;
SELECT test_support.act('b0000000-0000-4000-8000-0000000000e2', false);
DO $$
DECLARE r jsonb := public.answer_poll('quiz1', 'right');
BEGIN
  PERFORM test_support.assert_true(
    r ->> 'status' = 'correct' AND (r ->> 'points')::int = 1 AND (r ->> 'correct')::boolean AND (r ->> 'total')::int >= 1,
    'a correct answer awards the base points: ' || r::text);
END;
$$;
DO $$
DECLARE r jsonb := public.answer_poll('quiz1', 'wrong');
BEGIN
  PERFORM test_support.assert_true(
    r ->> 'status' = 'already' AND r ->> 'option_id' = 'right' AND (r ->> 'correct')::boolean,
    'a correct answer locks too: ' || r::text);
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

-- Awards: none for the wrong answer, one of the earned weight for each correct answer.
SELECT test_support.assert_true(
  NOT EXISTS (SELECT 1 FROM public.points_awards w JOIN public.attendees a ON a.id = w.attendee_id
     WHERE a.name = 'Pat Buyer' AND w.poll_ref = 'quiz1')
  AND (SELECT count(*) = 1 FROM public.points_awards w JOIN public.attendees a ON a.id = w.attendee_id
     WHERE a.name = 'Sol Solo' AND w.poll_ref = 'quiz1' AND w.points = 1)
  AND (SELECT count(*) = 1 FROM public.points_awards w JOIN public.attendees a ON a.id = w.attendee_id
     WHERE a.name = 'Ellie Eledancer' AND w.poll_ref = 'quiz1' AND w.points = 2),
  'only correct answers are awarded, once each, at the earned weight');

SELECT 'points pool tests passed';
