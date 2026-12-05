-- Surveys (schemas 39–42): ANY attendee session — the app's anonymous session or a signed-in
-- account — submits a survey ONCE. The answers are stored with NO author. Only a signed-in
-- account with a LINKED PASS earns its team the survey's points (on the survey's own tally,
-- never points_awards); everyone else's answers count without a point. Runs after
-- points-pool.sql and reuses its accounts: Pat Buyer (b…02, Piroufae), Ellie Eledancer (b…e1)
-- and Sol Solo (b…e2, no team), plus the organizer (a…03), a signed-in account with no pass
-- (a…04) and an anonymous session (a…01).

-- The organizer publishes the survey (1 point per submission) and a closed one.
SET ROLE authenticated;
SELECT test_support.act('a0000000-0000-4000-8000-000000000003', false);
SELECT public.save_survey('bb26', 'Feedback', 1, true, '{"steps": [{"id": "s1", "questions": [
  {"id": "overall", "type": "rating"},
  {"id": "first", "type": "single", "options": [{"id": "yes"}, {"id": "no"}]}]}]}'::jsonb);
SELECT public.save_survey('old', NULL, 5, false, NULL);
SELECT test_support.assert_error($q$SELECT public.save_survey('x', NULL, 1, true, '[]'::jsonb)$q$, '22023', 'bad_definition');
SELECT test_support.assert_error($q$SELECT public.save_survey('', NULL, 1, true, NULL)$q$, '22023', 'bad_survey');
RESET ROLE;
SELECT test_support.assert_true(
  (SELECT points = 1 AND open AND title = 'Feedback' FROM public.surveys WHERE survey_id = 'bb26')
  AND (SELECT points = 5 AND NOT open AND definition = '{}'::jsonb FROM public.surveys WHERE survey_id = 'old'),
  'save_survey stores the settings');

-- An account without a pass submits, without a point.
SET ROLE authenticated;
SELECT test_support.act('a0000000-0000-4000-8000-000000000004', false);
SELECT test_support.assert_true(public.survey_status('bb26') ->> 'status' = 'open', 'a pass-less account may answer');
DO $$
DECLARE r jsonb := public.submit_survey('bb26', '{"overall": 2}'::jsonb);
BEGIN
  PERFORM test_support.assert_true(
    r ->> 'status' = 'submitted' AND (r ->> 'points')::int = 0 AND r ->> 'team' IS NULL AND NOT (r ->> 'counted')::boolean,
    'a pass-less account submits without a point: ' || r::text);
END;
$$;
RESET ROLE;

-- An anonymous session (no sign-in at all) submits too, once, without a point.
SET ROLE authenticated;
SELECT test_support.act('a0000000-0000-4000-8000-000000000001', true);
DO $$
DECLARE r jsonb := public.submit_survey('bb26', '{"overall": 4}'::jsonb);
BEGIN
  PERFORM test_support.assert_true(
    r ->> 'status' = 'submitted' AND (r ->> 'points')::int = 0 AND NOT (r ->> 'counted')::boolean,
    'an anonymous session submits without a point: ' || r::text);
END;
$$;
SELECT test_support.assert_true(
  (public.submit_survey('bb26', '{"overall": 1}'::jsonb)) ->> 'status' = 'already'
  AND public.survey_status('bb26') ->> 'status' = 'submitted',
  'an anonymous session submits once');
RESET ROLE;
-- A session that is neither anonymous nor an emailed-code account is refused.
SET ROLE authenticated;
SELECT test_support.act_amr('a0000000-0000-4000-8000-000000000004', false, '[{"method": "password"}]'::jsonb);
SELECT test_support.assert_error($q$SELECT public.submit_survey('bb26', '{"q": 1}'::jsonb)$q$, '42501', 'session_required');
RESET ROLE;

-- Pat submits: the Piroufae earn 1. Unknown, closed and empty submissions are refused.
SET ROLE authenticated;
SELECT test_support.act('b0000000-0000-4000-8000-000000000002', false);
SELECT test_support.assert_error($q$SELECT public.submit_survey('nope', '{"q": 1}'::jsonb)$q$, '22023', 'survey_closed');
SELECT test_support.assert_error($q$SELECT public.submit_survey('old', '{"q": 1}'::jsonb)$q$, '22023', 'survey_closed');
SELECT test_support.assert_error($q$SELECT public.submit_survey('bb26', '{}'::jsonb)$q$, '22023', 'bad_answers');
SELECT test_support.assert_error($q$SELECT public.submit_survey('bb26', '[1]'::jsonb)$q$, '22023', 'bad_answers');
DO $$
DECLARE r jsonb := public.submit_survey('bb26', '{"overall": 5, "first": "yes"}'::jsonb);
BEGIN
  PERFORM test_support.assert_true(
    r ->> 'status' = 'submitted' AND lower(r ->> 'team') = 'piroufae' AND (r ->> 'points')::int = 1 AND (r ->> 'counted')::boolean,
    'a submission earns the team the survey points: ' || r::text);
END;
$$;
-- Once only: a second submission stores nothing.
DO $$
DECLARE r jsonb := public.submit_survey('bb26', '{"overall": 1}'::jsonb);
BEGIN
  PERFORM test_support.assert_true(
    r ->> 'status' = 'already' AND lower(r ->> 'team') = 'piroufae' AND (r ->> 'points')::int = 1,
    'a second submission is refused as already: ' || r::text);
END;
$$;
SELECT test_support.assert_true(
  (SELECT lower(m ->> 'team') = 'piroufae' AND m ->> 'status' = 'submitted' AND (m ->> 'points')::int = 1 AND NOT m ? 'answers'
   FROM (SELECT public.survey_status('bb26') AS m) x)
  AND public.survey_status('old') ->> 'status' = 'closed'
  AND public.survey_status('nope') ->> 'status' = 'closed',
  'the attendee reads where they stand (never the answers): ' || public.survey_status('bb26')::text);
RESET ROLE;

-- Ellie (Eledancers) and Sol (no team) submit too.
SET ROLE authenticated;
SELECT test_support.act('b0000000-0000-4000-8000-0000000000e1', false);
SELECT test_support.assert_true(
  (SELECT m ->> 'status' = 'open' AND (m ->> 'points')::int = 1 FROM (SELECT public.survey_status('bb26') AS m) x),
  'survey_status reports an open survey: ' || public.survey_status('bb26')::text);
SELECT (public.submit_survey('bb26', '{"overall": 4}'::jsonb)) ->> 'status';
RESET ROLE;
SET ROLE authenticated;
SELECT test_support.act('b0000000-0000-4000-8000-0000000000e2', false);
SELECT test_support.assert_true(
  (public.submit_survey('bb26', '{"overall": 3}'::jsonb)) ->> 'team' IS NULL,
  'a no-team attendee submits without a team');
RESET ROLE;

SELECT test_support.assert_true(
  (SELECT count(*) = 5 FROM public.survey_responses WHERE survey_id = 'bb26')
  AND (SELECT count(*) = 5 FROM public.survey_submissions WHERE survey_id = 'bb26')
  AND NOT EXISTS (SELECT 1 FROM public.points_awards WHERE reason LIKE 'survey%'),
  'one response and one submission per session; no pass points awarded');
-- The answers table has no way back to a person or a time.
SELECT test_support.assert_true(
  (SELECT array_agg(column_name::text ORDER BY column_name) FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'survey_responses') = ARRAY['answers', 'id', 'seq', 'survey_id'],
  'survey_responses holds only an id, its insertion number (schema 42), the survey and the answers');

-- The organizer's report: per-team tally and the anonymous answers.
SET ROLE authenticated;
SELECT test_support.act('a0000000-0000-4000-8000-000000000003', false);
DO $$
DECLARE r jsonb := (SELECT e FROM jsonb_array_elements(public.survey_report()) e WHERE e ->> 'survey_id' = 'bb26');
BEGIN
  PERFORM test_support.assert_true(
    (r ->> 'submissions')::int = 5
    AND (r ->> 'counted')::int = 3
    AND jsonb_array_length(r -> 'responses') = 5
    AND r -> 'definition' -> 'steps' -> 0 ->> 'id' = 's1'
    AND (r ->> 'responses_total')::int = 5 AND NOT (r ->> 'truncated')::boolean
    AND (SELECT jsonb_object_agg(lower(coalesce(t ->> 'team', '-')), (t ->> 'points')::int) FROM jsonb_array_elements(r -> 'teams') t)
      = '{"piroufae": 1, "eledancers": 1, "-": 1}'::jsonb
    AND (r -> 'responses') @> '[{"overall": 5, "first": "yes"}]'::jsonb,
    'survey_report tallies only the counted submissions and returns every answer: ' || r::text);
END;
$$;
RESET ROLE;

-- ── Schema 42: answers checked against the published survey, 5000 at most, bounded report ──
INSERT INTO auth.users (id, email, email_confirmed_at, is_anonymous) VALUES
  ('d0000000-0000-4000-8000-000000004201', NULL, NULL, true),
  ('d0000000-0000-4000-8000-000000004202', NULL, NULL, true),
  ('d0000000-0000-4000-8000-000000004203', NULL, NULL, true),
  ('d0000000-0000-4000-8000-000000004204', NULL, NULL, true),
  ('d0000000-0000-4000-8000-000000004205', NULL, NULL, true),
  ('d0000000-0000-4000-8000-000000004206', NULL, NULL, true);
SET ROLE authenticated;
SELECT test_support.act('a0000000-0000-4000-8000-000000000003', false);
SELECT public.save_survey('v42', 'Checked', 1, true, '{"steps": [
  {"id": "a", "questions": [
    {"id": "first", "type": "single", "options": [{"id": "yes"}, {"id": "no"}, {"id": "other", "other": true}]},
    {"id": "heard", "type": "multiple", "max": 2, "options": [{"id": "ig"}, {"id": "friends"}, {"id": "poster"}]},
    {"id": "overall", "type": "rating"},
    {"id": "venue", "type": "rating", "allow_na": true},
    {"id": "aspects", "type": "matrix", "allow_na": true, "items": [{"id": "music"}, {"id": "food"}]},
    {"id": "recommend", "type": "nps"},
    {"id": "ideas", "type": "text"}]},
  {"questions": [{"id": "orphan", "type": "text"}]}]}'::jsonb);
SELECT public.save_survey('race42', NULL, 1, true, '{"steps": [{"id": "a", "questions": [{"id": "overall", "type": "rating"}]}]}'::jsonb);
SELECT public.save_survey('cap42', NULL, 1, true, '{"steps": [{"id": "a", "questions": [{"id": "overall", "type": "rating"}]}]}'::jsonb);
RESET ROLE;

-- Only what matches the survey is stored: unknown keys, unknown choices, out-of-scale or
-- fractional scores, an N/A where none is offered and an Other text without Other are dropped;
-- a multiple choice keeps distinct known ids up to its maximum; text is trimmed and cut at 2000.
SET ROLE authenticated;
SELECT test_support.act('d0000000-0000-4000-8000-000000004201', true);
SELECT (public.submit_survey('v42', jsonb_build_object(
  'first', 'maybe', 'first__other', 'sneaky',
  'heard', jsonb_build_array('ig', 'ig', 'nope', 7, 'friends', 'poster'),
  'overall', 7, 'venue', 'na',
  'aspects', jsonb_build_object('music', 4, 'food', 'na', 'bogus', 3),
  'recommend', 9.5,
  'ideas', '  ' || repeat('x', 2500) || '  ',
  'orphan', 'not in a published step', 'evil', jsonb_build_object('a', 1)))) ->> 'status';
RESET ROLE;
SET ROLE authenticated;
SELECT test_support.act('d0000000-0000-4000-8000-000000004202', true);
SELECT (public.submit_survey('v42', '{"first": "other", "first__other": "  A poster  ", "overall": "na",
  "recommend": 0, "aspects": {"music": "na", "food": 6}}'::jsonb)) ->> 'status';
RESET ROLE;
-- Nothing valid left: refused as stale (answers were sent, none matches the published survey;
-- an empty submission stays bad_answers), and nothing is recorded for the session.
SET ROLE authenticated;
SELECT test_support.act('d0000000-0000-4000-8000-000000004203', true);
SELECT test_support.assert_error($q$SELECT public.submit_survey('v42', '{"evil": 1, "overall": "5", "recommend": 11}'::jsonb)$q$, '22023', 'stale_answers');
SELECT test_support.assert_error($q$SELECT public.submit_survey('v42', '{}'::jsonb)$q$, '22023', 'bad_answers');
SELECT test_support.assert_true(public.survey_status('v42') ->> 'status' = 'open', 'a refused submission leaves the survey open for that session');
RESET ROLE;
SELECT test_support.assert_true(
  (SELECT array_agg(answers ORDER BY seq) FROM public.survey_responses WHERE survey_id = 'v42') = ARRAY[
    jsonb_build_object('heard', jsonb_build_array('ig', 'friends'), 'venue', 'na',
                       'aspects', jsonb_build_object('music', 4, 'food', 'na'), 'ideas', repeat('x', 2000)),
    '{"first": "other", "first__other": "A poster", "recommend": 0, "aspects": {"music": "na"}}'::jsonb]
  AND (SELECT count(*) = 2 FROM public.survey_submissions WHERE survey_id = 'v42'),
  'submit_survey stores only answers that match the published survey: '
    || (SELECT jsonb_agg(answers ORDER BY seq) FROM public.survey_responses WHERE survey_id = 'v42')::text);

-- A parallel submission from the same session (its row stored first) stores no second answer.
CREATE FUNCTION test_support.parallel_survey_winner() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF pg_trigger_depth() = 1 AND NEW.survey_id = 'race42' THEN
    INSERT INTO public.survey_submissions (user_id, survey_id, team, points) VALUES (NEW.user_id, NEW.survey_id, NULL, 0);
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER parallel_survey_winner BEFORE INSERT ON public.survey_submissions
  FOR EACH ROW EXECUTE FUNCTION test_support.parallel_survey_winner();
SET ROLE authenticated;
SELECT test_support.act('d0000000-0000-4000-8000-000000004204', true);
SELECT test_support.assert_true(
  (public.submit_survey('race42', '{"overall": 4}'::jsonb)) ->> 'status' = 'already',
  'the losing parallel submission answers already');
RESET ROLE;
DROP TRIGGER parallel_survey_winner ON public.survey_submissions;
DROP FUNCTION test_support.parallel_survey_winner();
SELECT test_support.assert_true(
  NOT EXISTS (SELECT 1 FROM public.survey_responses WHERE survey_id = 'race42'),
  'the losing parallel submission stores no answers');

-- The ceiling: one real response (the oldest), then 4999 more up to 5000.
SET ROLE authenticated;
SELECT test_support.act('d0000000-0000-4000-8000-000000004205', true);
SELECT (public.submit_survey('cap42', '{"overall": 3}'::jsonb)) ->> 'status';
RESET ROLE;
INSERT INTO public.survey_responses (survey_id, answers)
  SELECT 'cap42', CASE WHEN g = 4999 THEN '{"overall": 5}' ELSE '{"overall": 1}' END::jsonb FROM generate_series(1, 4999) g;
SET ROLE authenticated;
SELECT test_support.act('d0000000-0000-4000-8000-000000004206', true);
SELECT test_support.assert_true(public.survey_status('cap42') ->> 'status' = 'full', 'a survey with 5000 responses reads as full');
SELECT test_support.assert_error($q$SELECT public.submit_survey('cap42', '{"overall": 4}'::jsonb)$q$, '22023', 'survey_full');
SELECT test_support.assert_true(public.survey_status('bb26') ->> 'status' = 'open', 'other surveys stay open');
RESET ROLE;
-- Whoever already answered still reads (and gets) their own submission.
SET ROLE authenticated;
SELECT test_support.act('d0000000-0000-4000-8000-000000004205', true);
SELECT test_support.assert_true(
  public.survey_status('cap42') ->> 'status' = 'submitted'
  AND (public.submit_survey('cap42', '{"overall": 2}'::jsonb)) ->> 'status' = 'already',
  'a full survey still tells an earlier submitter they answered');
RESET ROLE;
SELECT test_support.assert_true(
  (SELECT count(*) = 5000 FROM public.survey_responses WHERE survey_id = 'cap42'),
  'nothing past the ceiling is stored');

-- Ids are trimmed as the app's JavaScript trim() does: a tab, a no-break space, U+3000, U+FEFF
-- or a line separator around a published id is not part of it (btrim would keep all of them),
-- while a zero-width space (not whitespace to JavaScript) is. Of two questions with one id only
-- the first is checked: its rejection is not undone by a later twin.
RESET ROLE;
SELECT test_support.assert_true(
  public.app_js_trim(E'\t\n\u000b\f\r \u00a0\u1680\u2000\u200a\u2028\u2029\u202f\u205f\u3000\ufeffx y\t\u00a0') = 'x y'
  AND public.app_js_trim(E'\u200bzw') = E'\u200bzw'
  AND public.app_js_trim(E' \t ') = '',
  'app_js_trim strips exactly the whitespace JavaScript trim() strips');
INSERT INTO auth.users (id, email, email_confirmed_at, is_anonymous) VALUES
  ('d0000000-0000-4000-8000-000000004207', NULL, NULL, true);
SET ROLE authenticated;
SELECT test_support.act('a0000000-0000-4000-8000-000000000003', false);
SELECT public.save_survey('ws42', NULL, 1, true, '{"steps": [{"id": "\ta\u00a0", "questions": [
  {"id": "\u00a0pick\t", "type": "single", "options": [{"id": "\u3000yes\ufeff"}, {"id": "\nother\r", "other": true}]},
  {"id": "\ufeffgrid", "type": "matrix", "items": [{"id": "\u2028row\u2029"}, {"id": "\tnone"}]},
  {"id": "zwq", "type": "single", "options": [{"id": "\u200bzw"}]},
  {"id": "twice", "type": "rating"},
  {"id": " twice\t", "type": "text"},
  {"id": "\t\u00a0", "type": "text"}]}]}'::jsonb);
RESET ROLE;
SET ROLE authenticated;
SELECT test_support.act('d0000000-0000-4000-8000-000000004207', true);
SELECT (public.submit_survey('ws42', jsonb_build_object(
  'pick', 'other', 'pick__other', E'\u00a0By the sea\t',
  'grid', jsonb_build_object('row', 3, 'none', 9),
  'zwq', 'zw',
  'twice', 'free words'))) ->> 'status';
RESET ROLE;
SELECT test_support.assert_true(
  (SELECT answers FROM public.survey_responses WHERE survey_id = 'ws42')
    = '{"pick": "other", "pick__other": "By the sea", "grid": {"row": 3}}'::jsonb,
  'whitespace-padded ids match the trimmed ids the app sends; a duplicate id cannot accept what the first rejected: '
    || (SELECT answers FROM public.survey_responses WHERE survey_id = 'ws42')::text);

-- An "Other" text never lands at the key of a real question: with a question "visit__other"
-- (before or after "visit"), free text sent as visit's Other is dropped, and that question's own
-- answer is checked as any other.
INSERT INTO auth.users (id, email, email_confirmed_at, is_anonymous) VALUES
  ('d0000000-0000-4000-8000-000000004208', NULL, NULL, true),
  ('d0000000-0000-4000-8000-000000004209', NULL, NULL, true),
  ('d0000000-0000-4000-8000-000000004210', NULL, NULL, true);
SET ROLE authenticated;
SELECT test_support.act('a0000000-0000-4000-8000-000000000003', false);
SELECT public.save_survey('oth42', NULL, 1, true, '{"steps": [{"id": "a", "questions": [
  {"id": "visit", "type": "single", "options": [{"id": "a"}, {"id": "x", "other": true}]},
  {"id": "visit__other", "type": "rating"}]}]}'::jsonb);
SELECT public.save_survey('oth42b', NULL, 1, true, '{"steps": [{"id": "a", "questions": [
  {"id": "visit__other", "type": "rating"},
  {"id": "visit", "type": "single", "options": [{"id": "a"}, {"id": "x", "other": true}]}]}]}'::jsonb);
RESET ROLE;
SET ROLE authenticated;
SELECT test_support.act('d0000000-0000-4000-8000-000000004208', true);
SELECT (public.submit_survey('oth42', '{"visit": "x", "visit__other": "free words"}'::jsonb)) ->> 'status';
SELECT (public.submit_survey('oth42b', '{"visit": "x", "visit__other": "free words"}'::jsonb)) ->> 'status';
RESET ROLE;
SET ROLE authenticated;
SELECT test_support.act('d0000000-0000-4000-8000-000000004209', true);
SELECT (public.submit_survey('oth42', '{"visit": "x", "visit__other": 4}'::jsonb)) ->> 'status';
SELECT (public.submit_survey('oth42b', '{"visit": "x", "visit__other": 4}'::jsonb)) ->> 'status';
RESET ROLE;
SELECT test_support.assert_true(
  (SELECT array_agg(answers ORDER BY survey_id, seq) FROM public.survey_responses WHERE survey_id IN ('oth42', 'oth42b')) = ARRAY[
    '{"visit": "x"}'::jsonb, '{"visit": "x", "visit__other": 4}'::jsonb,
    '{"visit": "x"}'::jsonb, '{"visit": "x", "visit__other": 4}'::jsonb],
  'a real question id wins over an Other text key, whichever comes first: '
    || (SELECT jsonb_agg(answers ORDER BY survey_id, seq) FROM public.survey_responses WHERE survey_id IN ('oth42', 'oth42b'))::text);

-- A value of the wrong kind is dropped, never raised on: a string (or object) where a multiple
-- choice expects a list, a list where a single choice expects a string, and a multiple-choice
-- question whose id is another question's Other key, sent free text.
INSERT INTO auth.users (id, email, email_confirmed_at, is_anonymous) VALUES
  ('d0000000-0000-4000-8000-000000004211', NULL, NULL, true);
SET ROLE authenticated;
SELECT test_support.act('a0000000-0000-4000-8000-000000000003', false);
SELECT public.save_survey('kind42', NULL, 1, true, '{"steps": [{"id": "a", "questions": [
  {"id": "q", "type": "single", "options": [{"id": "a"}, {"id": "x", "other": true}]},
  {"id": "q__other", "type": "multiple", "options": [{"id": "a"}, {"id": "o", "other": true}]},
  {"id": "heard", "type": "multiple", "options": [{"id": "ig"}, {"id": "o", "other": true}]},
  {"id": "pick", "type": "single", "options": [{"id": "a"}, {"id": "o", "other": true}]},
  {"id": "grid", "type": "matrix", "items": [{"id": "r"}]},
  {"id": "ok", "type": "rating"}]}]}'::jsonb);
RESET ROLE;
SET ROLE authenticated;
SELECT test_support.act('d0000000-0000-4000-8000-000000004211', true);
SELECT (public.submit_survey('kind42', '{"q": "x", "q__other": "free", "q__other__other": "more",
  "heard": "ig", "heard__other": "text", "pick": ["o"], "pick__other": "text", "grid": [3], "ok": 4}'::jsonb)) ->> 'status';
RESET ROLE;
SELECT test_support.assert_true(
  (SELECT answers FROM public.survey_responses WHERE survey_id = 'kind42') = '{"q": "x", "ok": 4}'::jsonb,
  'values of the wrong kind are dropped without an error: '
    || (SELECT answers FROM public.survey_responses WHERE survey_id = 'kind42')::text);

-- A maximum is read as JavaScript Number() reads it (readQuestion; src/lib/public/__tests__/survey.test.ts
-- pins the same cases): 0 below = no maximum. JSON 1e400 is Infinity to JavaScript (no maximum);
-- a huge finite one ("0xfffffffffff") is capped at 1000000, which keeps every pick as well.
SELECT test_support.assert_true(
  (SELECT array_agg(coalesce(public.app_survey_max(t.v), 0) ORDER BY t.n) FROM (VALUES
    (1, '"2e0"'::jsonb), (2, '"0x2"'), (3, '"0o3"'), (4, '"0b10"'), (5, '"\u00a02.5\t"'), (6, '2.5'),
    (7, 'true'), (8, '["2"]'), (9, '[2.5]'), (10, '"3"'), (11, '"02"'), (12, '".5e1"'),
    (13, '[true]'), (14, '""'), (15, '"-2"'), (16, '"1e400"'), (17, '"Infinity"'), (18, '"+0x2"'),
    (19, 'null'), (20, '1e400'), (21, '"1e-400"'), (22, '0.4'), (23, 'false'), (24, '[]'),
    (25, '["1", "2"]'), (26, '{"a": 1}'), (27, '"0x"'), (28, '"2 3"'), (29, '"0xfffffffffff"'), (30, '1.5')
  ) t(n, v)) = ARRAY[2, 2, 3, 2, 3, 3, 1, 2, 3, 3, 2, 5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1000000, 2],
  'app_survey_max reads a maximum as JavaScript Number() does: '
    || (SELECT array_agg(coalesce(public.app_survey_max(t.v), 0) ORDER BY t.n) FROM (VALUES
    (1, '"2e0"'::jsonb), (2, '"0x2"'), (3, '"0o3"'), (4, '"0b10"'), (5, '"\u00a02.5\t"'), (6, '2.5'),
    (7, 'true'), (8, '["2"]'), (9, '[2.5]'), (10, '"3"'), (11, '"02"'), (12, '".5e1"'),
    (13, '[true]'), (14, '""'), (15, '"-2"'), (16, '"1e400"'), (17, '"Infinity"'), (18, '"+0x2"'),
    (19, 'null'), (20, '1e400'), (21, '"1e-400"'), (22, '0.4'), (23, 'false'), (24, '[]'),
    (25, '["1", "2"]'), (26, '{"a": 1}'), (27, '"0x"'), (28, '"2 3"'), (29, '"0xfffffffffff"'), (30, '1.5')
  ) t(n, v))::text);
-- And end to end: "2e0" keeps two picks (it was unlimited before), "0x1" one.
SET ROLE authenticated;
SELECT test_support.act('a0000000-0000-4000-8000-000000000003', false);
SELECT public.save_survey('max42', NULL, 1, true, '{"steps": [{"id": "a", "questions": [
  {"id": "two", "type": "multiple", "max": "2e0", "options": [{"id": "a"}, {"id": "b"}, {"id": "c"}]},
  {"id": "one", "type": "multiple", "max": "0x1", "options": [{"id": "a"}, {"id": "b"}, {"id": "c"}]}]}]}'::jsonb);
RESET ROLE;
SET ROLE authenticated;
SELECT test_support.act('d0000000-0000-4000-8000-000000004210', true);
SELECT (public.submit_survey('max42', '{"two": ["a", "b", "c"], "one": ["c", "b"]}'::jsonb)) ->> 'status';
RESET ROLE;
SELECT test_support.assert_true(
  (SELECT answers FROM public.survey_responses WHERE survey_id = 'max42') = '{"two": ["a", "b"], "one": ["c"]}'::jsonb,
  'a string maximum keeps as many picks as the app allows: '
    || (SELECT answers FROM public.survey_responses WHERE survey_id = 'max42')::text);

-- The report carries the total and only the latest 1000 responses.
SET ROLE authenticated;
SELECT test_support.act('a0000000-0000-4000-8000-000000000003', false);
DO $$
DECLARE r jsonb := (SELECT e FROM jsonb_array_elements(public.survey_report()) e WHERE e ->> 'survey_id' = 'cap42');
BEGIN
  PERFORM test_support.assert_true(
    jsonb_array_length(r -> 'responses') = 1000
    AND (r ->> 'responses_total')::int = 5000
    AND (r ->> 'truncated')::boolean
    AND (r -> 'responses') @> '[{"overall": 5}]'::jsonb
    AND NOT (r -> 'responses') @> '[{"overall": 3}]'::jsonb,
    'survey_report returns the latest 1000 of 5000 responses, flagged truncated: '
      || jsonb_build_object('total', r -> 'responses_total', 'truncated', r -> 'truncated', 'n', jsonb_array_length(r -> 'responses'))::text);
END;
$$;
RESET ROLE;

SELECT 'survey tests passed';
