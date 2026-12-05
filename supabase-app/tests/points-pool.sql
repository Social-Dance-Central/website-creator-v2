-- The points-pool quiz (schemas 35–38, parallel answers schema 41): a signed-in attendee with a LINKED PASS answers a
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

-- ── Schema 38: VOTE questions, never for your own team, changeable ──────────
SET ROLE authenticated;
SELECT test_support.act('a0000000-0000-4000-8000-000000000003', false);
SELECT public.save_poll_question('choreo', 'vote', 0, NULL);
SELECT public.save_poll_options('choreo', jsonb_build_array(
  jsonb_build_object('option_id', 'mischief', 'label', 'Mischief', 'team', 'Spinvokers'),
  jsonb_build_object('option_id', 'balance', 'label', 'Balance', 'team', ' Piroufae '),
  jsonb_build_object('option_id', 'connection', 'label', 'Connection', 'team', 'Eledancers')
));
SELECT public.save_poll_question('choreo-pts', 'vote', 1, NULL);
SELECT public.save_poll_options('choreo-pts', jsonb_build_array(
  jsonb_build_object('option_id', 'mischief', 'team', 'Spinvokers'),
  jsonb_build_object('option_id', 'connection', 'team', 'Eledancers')
));
RESET ROLE;
SELECT test_support.assert_true(
  (SELECT array_agg(option_id || ':' || coalesce(team, '-') ORDER BY option_id) FROM public.pool_options WHERE poll_id = 'choreo')
    = ARRAY['balance:piroufae', 'connection:eledancers', 'mischief:spinvokers'],
  'each vote option stores its team lower-cased');

-- Pat (on Piroufae here; scoring.sql moved Pat to another house, and the stray spaces and case
-- check the team match is trimmed and case-blind) cannot vote for the Piroufae choreo:
-- refused, nothing stored.
UPDATE public.attendees SET team = ' PIROUFAE ' WHERE name = 'Pat Buyer';
SET ROLE authenticated;
SELECT test_support.act('b0000000-0000-4000-8000-000000000002', false);
SELECT test_support.assert_error($q$SELECT public.answer_poll('choreo', 'balance')$q$, '22023', 'own_team');
SELECT test_support.assert_true(
  NOT EXISTS (SELECT 1 FROM public.poll_votes WHERE poll_id = 'choreo'),
  'an own-team vote stores nothing');
DO $$
DECLARE r jsonb := public.answer_poll('choreo', 'mischief');
BEGIN
  PERFORM test_support.assert_true(
    r ->> 'status' = 'voted' AND r ->> 'option_id' = 'mischief' AND (r ->> 'points')::int = 0 AND (r ->> 'correct')::boolean,
    'a vote for another team is accepted: ' || r::text);
END;
$$;
-- A vote can be changed: it moves, still one row.
DO $$
DECLARE r jsonb := public.answer_poll('choreo', 'connection');
BEGIN
  PERFORM test_support.assert_true(
    r ->> 'status' = 'voted' AND r ->> 'option_id' = 'connection' AND (r ->> 'points')::int = 0,
    'voting again moves the vote: ' || r::text);
END;
$$;
-- Switching to the own team is refused and the earlier vote stays.
SELECT test_support.assert_error($q$SELECT public.answer_poll('choreo', 'balance')$q$, '22023', 'own_team');
SELECT test_support.assert_true(
  (SELECT count(*) = 1 AND bool_and(option_id = 'connection' AND correct) FROM public.poll_votes WHERE poll_id = 'choreo'),
  'one vote per attendee, on the latest allowed pick');
-- A points-1 vote awards its point once, even after a change.
DO $$
DECLARE
  a jsonb := public.answer_poll('choreo-pts', 'mischief');
  b jsonb := public.answer_poll('choreo-pts', 'connection');
BEGIN
  PERFORM test_support.assert_true(
    a ->> 'status' = 'voted' AND (a ->> 'points')::int = 1 AND b ->> 'status' = 'voted' AND (b ->> 'points')::int = 0,
    'the first vote earns the point, a change earns nothing: ' || a::text || ' / ' || b::text);
END;
$$;
RESET ROLE;
SELECT test_support.assert_true(
  NOT EXISTS (SELECT 1 FROM public.points_awards WHERE poll_ref = 'choreo')
  AND (SELECT count(*) = 1 AND sum(w.points) = 1 FROM public.points_awards w JOIN public.attendees a ON a.id = w.attendee_id
       WHERE a.name = 'Pat Buyer' AND w.poll_ref = 'choreo-pts'),
  'a 0-point vote awards nothing; a 1-point vote awards 1 once');

-- The Eledancer cannot vote for the Eledancers choreo; votes Mischief.
SET ROLE authenticated;
SELECT test_support.act('b0000000-0000-4000-8000-0000000000e1', false);
SELECT test_support.assert_error($q$SELECT public.answer_poll('choreo', 'connection')$q$, '22023', 'own_team');
SELECT (public.answer_poll('choreo', 'mischief')) ->> 'status';
RESET ROLE;

-- Organizers see the moved tally: Pat's vote left Mischief for Connection.
SET ROLE authenticated;
SELECT test_support.act('a0000000-0000-4000-8000-000000000003', false);
SELECT test_support.assert_true(
  (SELECT jsonb_object_agg(e ->> 'option_id', (e ->> 'votes')::int)
     FROM jsonb_array_elements(public.poll_vote_counts()) e WHERE e ->> 'poll_id' = 'choreo')
    = '{"mischief": 1, "connection": 1}'::jsonb,
  'poll_vote_counts follows a changed vote: ' || public.poll_vote_counts()::text);
RESET ROLE;

-- ── Schema 41: answers sent in parallel ─────────────────────────────────────
-- A test trigger plays the parallel request that stores its lock row AFTER answer_poll read
-- "no answer yet" and BEFORE its own insert (what two simultaneous taps do). The winner here
-- locked the quiz on the WRONG option, the text question, and the vote on option b.
CREATE FUNCTION test_support.parallel_lock_winner() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF pg_trigger_depth() = 1 AND NEW.poll_id IN ('race-quiz', 'race-text', 'race-vote') THEN
    INSERT INTO public.poll_votes (user_id, poll_id, option_id, correct)
    VALUES (NEW.user_id, NEW.poll_id,
            CASE NEW.poll_id WHEN 'race-quiz' THEN 'wrong' WHEN 'race-text' THEN 'text' ELSE 'b' END,
            NEW.poll_id <> 'race-quiz');
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER parallel_lock_winner BEFORE INSERT ON public.poll_votes
  FOR EACH ROW EXECUTE FUNCTION test_support.parallel_lock_winner();

SET ROLE authenticated;
SELECT test_support.act('a0000000-0000-4000-8000-000000000003', false);
SELECT public.save_poll_options('race-quiz', jsonb_build_array(
  jsonb_build_object('option_id', 'right', 'points', 3, 'label', 'Right'),
  jsonb_build_object('option_id', 'wrong', 'points', 0, 'label', 'Wrong')));
SELECT public.save_poll_question('race-text', 'text', 1, NULL);
SELECT public.save_poll_question('race-vote', 'vote', 1, NULL);
SELECT public.save_poll_options('race-vote', jsonb_build_array(
  jsonb_build_object('option_id', 'a', 'points', 0, 'label', 'A'),
  jsonb_build_object('option_id', 'b', 'points', 0, 'label', 'B')));
SELECT test_support.act('b0000000-0000-4000-8000-000000000002', false);
DO $$
DECLARE
  r jsonb := public.answer_poll('race-quiz', 'right');
BEGIN
  -- The losing request must neither score nor reveal that its option was the right one.
  PERFORM test_support.assert_true(
    r ->> 'status' = 'already' AND r ->> 'option_id' = 'wrong' AND (r ->> 'correct')::boolean = false AND (r ->> 'points')::int = 0,
    'a parallel quiz answer returns the stored answer and earns nothing: ' || r::text);
  r := public.answer_poll_text('race-text', 'second copy');
  PERFORM test_support.assert_true(r ->> 'status' = 'already' AND (r ->> 'points')::int = 0,
    'a parallel text answer is not stored twice: ' || r::text);
  r := public.answer_poll('race-vote', 'a');
  PERFORM test_support.assert_true(r ->> 'status' = 'voted' AND (r ->> 'points')::int = 0,
    'a parallel first vote earns nothing more: ' || r::text);
END;
$$;
RESET ROLE;
SELECT test_support.assert_true(
  NOT EXISTS (SELECT 1 FROM public.points_awards WHERE poll_ref IN ('race-quiz', 'race-text', 'race-vote')),
  'no award from the losing parallel requests');
SELECT test_support.assert_true(
  NOT EXISTS (SELECT 1 FROM public.pool_text_answers WHERE poll_id = 'race-text'),
  'the losing text answer is not stored');
SELECT test_support.assert_true(
  (SELECT option_id FROM public.poll_votes v JOIN public.attendees a ON a.user_id = v.user_id
    WHERE v.poll_id = 'race-vote' AND a.name = 'Pat Buyer') = 'a',
  'the parallel vote moved to the later pick');
DROP TRIGGER parallel_lock_winner ON public.poll_votes;
DROP FUNCTION test_support.parallel_lock_winner();

-- ── Schema 42: the option's own points decide what is correct ──────────────
-- 'bonus-zero': the right option is worth 1, the Eledancers row was left at the editor's
-- default 0 and the Piroufae earn 3. 'bonus-wrong': a positive Eledancers value sits on the
-- WRONG option. (Pat is still on ' PIROUFAE ' from the vote tests: matched trimmed, case-blind.)
SET ROLE authenticated;
SELECT test_support.act('a0000000-0000-4000-8000-000000000003', false);
SELECT public.save_poll_options('bonus-zero', jsonb_build_array(
  jsonb_build_object('option_id', 'right', 'points', 1, 'team_points', jsonb_build_object('Eledancers', 0, 'Piroufae', 3)),
  jsonb_build_object('option_id', 'wrong', 'points', 0)));
SELECT public.save_poll_options('bonus-wrong', jsonb_build_array(
  jsonb_build_object('option_id', 'right', 'points', 1),
  jsonb_build_object('option_id', 'wrong', 'points', 0, 'team_points', jsonb_build_object('Eledancers', 5))));
RESET ROLE;

SET ROLE authenticated;
SELECT test_support.act('b0000000-0000-4000-8000-0000000000e1', false);
DO $$
DECLARE r jsonb := public.answer_poll('bonus-zero', 'right');
BEGIN
  PERFORM test_support.assert_true(
    r ->> 'status' = 'correct' AND (r ->> 'correct')::boolean AND (r ->> 'points')::int = 1,
    'a team value of 0 on the right option still scores it correct with the base points: ' || r::text);
  r := public.answer_poll('bonus-wrong', 'wrong');
  PERFORM test_support.assert_true(
    r ->> 'status' = 'wrong' AND (r ->> 'correct')::boolean = false AND (r ->> 'points')::int = 0,
    'a team value on the wrong option never makes it correct: ' || r::text);
END;
$$;
RESET ROLE;
-- A positive team value replaces the amount on the right option.
SET ROLE authenticated;
SELECT test_support.act('b0000000-0000-4000-8000-000000000002', false);
DO $$
DECLARE r jsonb := public.answer_poll('bonus-zero', 'right');
BEGIN
  PERFORM test_support.assert_true(
    r ->> 'status' = 'correct' AND (r ->> 'points')::int = 3,
    'a positive team value replaces the points: ' || r::text);
END;
$$;
RESET ROLE;
SELECT test_support.assert_true(
  (SELECT count(*) = 1 AND sum(w.points) = 1 FROM public.points_awards w JOIN public.attendees a ON a.id = w.attendee_id
     WHERE a.name = 'Ellie Eledancer' AND w.poll_ref = 'bonus-zero')
  AND NOT EXISTS (SELECT 1 FROM public.points_awards WHERE poll_ref = 'bonus-wrong')
  AND (SELECT v.correct = false FROM public.poll_votes v WHERE v.poll_id = 'bonus-wrong')
  AND (SELECT count(*) = 1 AND sum(w.points) = 3 FROM public.points_awards w JOIN public.attendees a ON a.id = w.attendee_id
     WHERE a.name = 'Pat Buyer' AND w.poll_ref = 'bonus-zero'),
  'awards follow the option''s own points; the wrong option is locked as wrong');

SELECT 'points pool tests passed';
