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

-- ── Schema 37: explanations and free-text questions ─────────────────────────
-- The organizer gives quiz2 an explanation and publishes a free-text 'feedback' question.
SET ROLE authenticated;
SELECT test_support.act('a0000000-0000-4000-8000-000000000003', false);
SELECT public.save_poll_options('quiz2', jsonb_build_array(
  jsonb_build_object('option_id', 'yes', 'points', 1),
  jsonb_build_object('option_id', 'no', 'points', 0)
));
SELECT public.save_poll_question('quiz2', 'choice', 1, '  Consent works both ways.  ');
SELECT public.save_poll_question('feedback', 'text', 1, 'Thanks!');
SELECT test_support.assert_error($q$SELECT public.save_poll_question('x', 'essay', 1, NULL)$q$, '22023', 'bad_kind');
SELECT test_support.assert_true(
  (SELECT explanation = 'Consent works both ways.' FROM public.pool_questions WHERE poll_id = 'quiz2'),
  'the explanation is stored trimmed');
-- Nobody has answered yet.
SELECT test_support.assert_true(public.pool_text_answer_list() = '[]'::jsonb, 'no free-text answers yet');
RESET ROLE;

-- Pat answers quiz2 wrong: the explanation comes back, and again on the locked answer.
SET ROLE authenticated;
SELECT test_support.act('b0000000-0000-4000-8000-000000000002', false);
DO $$
DECLARE r jsonb := public.answer_poll('quiz2', 'no');
BEGIN
  PERFORM test_support.assert_true(
    r ->> 'status' = 'wrong' AND r ->> 'explanation' = 'Consent works both ways.',
    'a wrong answer returns the explanation: ' || r::text);
  r := public.answer_poll('quiz2', 'yes');
  PERFORM test_support.assert_true(
    r ->> 'status' = 'already' AND r ->> 'explanation' = 'Consent works both ways.',
    'the locked answer returns the explanation: ' || r::text);
END;
$$;
-- A free-text question is not answered through answer_poll; a choice one not through the text path.
SELECT test_support.assert_error($q$SELECT public.answer_poll('feedback', 'text')$q$, '22023', 'invalid_option');
SELECT test_support.assert_error($q$SELECT public.answer_poll_text('quiz2', 'hello')$q$, '22023', 'not_text_question');
SELECT test_support.assert_error($q$SELECT public.answer_poll_text('feedback', '   ')$q$, '22023', 'bad_answer');
DO $$
DECLARE r jsonb := public.answer_poll_text('feedback', '  More water at the venue please  ');
BEGIN
  PERFORM test_support.assert_true(
    r ->> 'status' = 'answered' AND (r ->> 'points')::int = 1 AND r ->> 'explanation' = 'Thanks!',
    'a free-text answer earns its point and returns the explanation: ' || r::text);
  r := public.answer_poll_text('feedback', 'a second answer');
  PERFORM test_support.assert_true(r ->> 'status' = 'already', 'one free-text answer per attendee: ' || r::text);
END;
$$;
-- The caller reads their own answers with the explanations.
DO $$
DECLARE a jsonb := public.my_pool_answers();
BEGIN
  PERFORM test_support.assert_true(
    EXISTS (SELECT 1 FROM jsonb_array_elements(a) e WHERE e ->> 'poll_id' = 'feedback' AND e ->> 'option_id' = 'text'
            AND (e ->> 'correct')::boolean AND e ->> 'explanation' = 'Thanks!')
    AND EXISTS (SELECT 1 FROM jsonb_array_elements(a) e WHERE e ->> 'poll_id' = 'quiz2' AND e ->> 'option_id' = 'no'
            AND NOT (e ->> 'correct')::boolean AND e ->> 'explanation' = 'Consent works both ways.')
    AND EXISTS (SELECT 1 FROM jsonb_array_elements(a) e WHERE e ->> 'poll_id' = 'quiz1' AND e ->> 'explanation' IS NULL),
    'my_pool_answers lists the caller''s answers with their explanations: ' || a::text);
END;
$$;
-- A plain account cannot read the free-text answers.
SELECT test_support.assert_error($q$SELECT public.pool_text_answer_list()$q$, '42501', 'organizers only');
RESET ROLE;

-- The Eledancer answers too; the organizer reads both texts, newest first, with no author.
SET ROLE authenticated;
SELECT test_support.act('b0000000-0000-4000-8000-0000000000e1', false);
SELECT public.answer_poll_text('feedback', 'Loved the battles');
DO $$
DECLARE r jsonb := public.answer_poll('quiz2', 'yes');
BEGIN
  PERFORM test_support.assert_true(
    r ->> 'status' = 'correct' AND r ->> 'explanation' = 'Consent works both ways.',
    'a correct answer returns the explanation: ' || r::text);
END;
$$;
RESET ROLE;
SET ROLE authenticated;
SELECT test_support.act('a0000000-0000-4000-8000-000000000003', false);
SELECT test_support.assert_true(
  public.pool_text_answer_list() = '[{"poll_id": "feedback", "answers": ["Loved the battles", "More water at the venue please"]}]'::jsonb,
  'organizers read the anonymous free-text answers, newest first: ' || public.pool_text_answer_list()::text);
RESET ROLE;
SELECT test_support.assert_true(
  NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'pool_text_answers'
              AND column_name IN ('user_id', 'attendee_id', 'created_by')),
  'free-text answers carry no author column');
SELECT test_support.assert_true(
  (SELECT count(*) = 1 FROM public.points_awards w JOIN public.attendees a ON a.id = w.attendee_id
     WHERE a.name = 'Pat Buyer' AND w.poll_ref = 'feedback' AND w.points = 1)
  AND NOT EXISTS (SELECT 1 FROM public.points_awards w JOIN public.attendees a ON a.id = w.attendee_id
     WHERE a.name = 'Pat Buyer' AND w.poll_ref = 'quiz2'),
  'a free-text answer earns one point once; the wrong quiz answer earns nothing');

SELECT 'points pool tests passed';
