-- Surveys (schema 39): a signed-in attendee with a LINKED PASS submits a survey ONCE. The
-- answers are stored with NO author; the submission earns the attendee's team the survey's
-- points on the survey's own tally (never points_awards). Runs after points-pool.sql and
-- reuses its accounts: Pat Buyer (b…02, Piroufae), Ellie Eledancer (b…e1) and Sol Solo
-- (b…e2, no team), plus the organizer (a…03) and a signed-in account with no pass (a…04).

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

-- An account without a pass cannot submit.
SET ROLE authenticated;
SELECT test_support.act('a0000000-0000-4000-8000-000000000004', false);
SELECT test_support.assert_error($q$SELECT public.submit_survey('bb26', '{"q": 1}'::jsonb)$q$, '22023', 'no_pass');
SELECT test_support.assert_true(public.survey_status('bb26') ->> 'status' = 'no_pass', 'survey_status reports a missing pass up front');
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
    r ->> 'status' = 'submitted' AND lower(r ->> 'team') = 'piroufae' AND (r ->> 'points')::int = 1,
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
  (SELECT m ->> 'status' = 'open' AND m ->> 'team' = 'Eledancers' AND (m ->> 'points')::int = 1 FROM (SELECT public.survey_status('bb26') AS m) x),
  'survey_status names the team that would earn the points: ' || public.survey_status('bb26')::text);
SELECT (public.submit_survey('bb26', '{"overall": 4}'::jsonb)) ->> 'status';
RESET ROLE;
SET ROLE authenticated;
SELECT test_support.act('b0000000-0000-4000-8000-0000000000e2', false);
SELECT test_support.assert_true(
  (public.submit_survey('bb26', '{"overall": 3}'::jsonb)) ->> 'team' IS NULL,
  'a no-team attendee submits without a team');
RESET ROLE;

SELECT test_support.assert_true(
  (SELECT count(*) = 3 FROM public.survey_responses WHERE survey_id = 'bb26')
  AND (SELECT count(*) = 3 FROM public.survey_submissions WHERE survey_id = 'bb26')
  AND NOT EXISTS (SELECT 1 FROM public.points_awards WHERE reason LIKE 'survey%'),
  'one response and one submission each; no pass points awarded');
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
    (r ->> 'submissions')::int = 3
    AND jsonb_array_length(r -> 'responses') = 3
    AND r -> 'definition' = '{"steps": []}'::jsonb
    AND (SELECT jsonb_object_agg(lower(coalesce(t ->> 'team', '-')), (t ->> 'points')::int) FROM jsonb_array_elements(r -> 'teams') t)
      = '{"piroufae": 1, "eledancers": 1, "-": 1}'::jsonb
    AND (r -> 'responses') @> '[{"overall": 5, "first": "yes"}]'::jsonb,
    'survey_report returns the tally and the answers: ' || r::text);
END;
$$;
RESET ROLE;

SELECT 'survey tests passed';
