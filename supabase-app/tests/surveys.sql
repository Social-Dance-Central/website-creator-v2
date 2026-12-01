-- Surveys (schemas 39–40): ANY attendee session — the app's anonymous session or a signed-in
-- account — submits a survey ONCE. The answers are stored with NO author. Only a signed-in
-- account with a LINKED PASS earns its team the survey's points (on the survey's own tally,
-- never points_awards); everyone else's answers count without a point. Runs after
-- points-pool.sql and reuses its accounts: Pat Buyer (b…02, Piroufae), Ellie Eledancer (b…e1)
-- and Sol Solo (b…e2, no team), plus the organizer (a…03), a signed-in account with no pass
-- (a…04) and an anonymous session (a…01).

-- The organizer publishes the survey (1 point per submission) and a closed one.
SET ROLE authenticated;
SELECT test_support.act('a0000000-0000-4000-8000-000000000003', false);
SELECT public.save_survey('bb26', 'Feedback', 1, true, '{"steps": []}'::jsonb);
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
    WHERE table_schema = 'public' AND table_name = 'survey_responses') = ARRAY['answers', 'id', 'survey_id'],
  'survey_responses holds only an id, the survey and the answers');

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
    AND r -> 'definition' = '{"steps": []}'::jsonb
    AND (SELECT jsonb_object_agg(lower(coalesce(t ->> 'team', '-')), (t ->> 'points')::int) FROM jsonb_array_elements(r -> 'teams') t)
      = '{"piroufae": 1, "eledancers": 1, "-": 1}'::jsonb
    AND (r -> 'responses') @> '[{"overall": 5, "first": "yes"}]'::jsonb,
    'survey_report tallies only the counted submissions and returns every answer: ' || r::text);
END;
$$;
RESET ROLE;

SELECT 'survey tests passed';
