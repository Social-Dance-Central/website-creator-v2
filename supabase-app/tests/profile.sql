-- The attendee's own public profile (schema 16), against REAL PostgreSQL. Runs after
-- door-list.sql in the same database and reuses its helpers and people: Pat Buyer (account
-- b…02) wears band B0000006 and is in team Piroufae.
INSERT INTO auth.users (id, email, email_confirmed_at, is_anonymous) VALUES
  ('b0000000-0000-4000-8000-000000000012', 'noticket@fest.test', now(), false);

DO $$
BEGIN
  PERFORM test_support.assert_true(
    NOT has_function_privilege('anon', 'public.update_my_profile(boolean,text,text)', 'EXECUTE')
    AND has_function_privilege('authenticated', 'public.update_my_profile(boolean,text,text)', 'EXECUTE')
    AND has_function_privilege('anon', 'public.public_profile_card(text)', 'EXECUTE')
    AND NOT has_column_privilege('authenticated', 'public.attendees', 'public_name', 'INSERT,UPDATE'),
    'attendees set their profile through update_my_profile only; anyone may read a public card');
  PERFORM test_support.assert_true(public.public_profile_card('B0000006') IS NULL, 'a profile is private until its owner says otherwise');
END;
$$;

SET ROLE authenticated;
-- Who may not.
SELECT test_support.act('b0000000-0000-4000-8000-000000000007', true);
SELECT test_support.assert_error($q$SELECT public.update_my_profile(true, 'x', NULL)$q$, '42501', 'account_session_required');
SELECT test_support.act_amr('b0000000-0000-4000-8000-000000000002', false, '[{"method": "password", "timestamp": 1}]'::jsonb);
SELECT test_support.assert_error($q$SELECT public.update_my_profile(true, 'x', NULL)$q$, '42501', 'account_session_required');
SELECT test_support.act('b0000000-0000-4000-8000-000000000012', false);
SELECT test_support.assert_error($q$SELECT public.update_my_profile(true, 'x', NULL)$q$, '22023', 'no_pass');
-- Pat makes the profile public with a name and an Instagram link.
SELECT test_support.act('b0000000-0000-4000-8000-000000000002', false);
SELECT test_support.assert_error($q$SELECT public.update_my_profile(true, 'Pat', 'not a handle')$q$, '22023', 'bad_instagram');
DO $$
DECLARE
  p jsonb := public.update_my_profile(true, '  Pat   the Buyer ', 'https://www.instagram.com/pat.dances?igsh=x');
BEGIN
  PERFORM test_support.assert_true(
    (p -> 'pass' ->> 'profile_public')::boolean AND p -> 'pass' ->> 'public_name' = 'Pat the Buyer' AND p -> 'pass' ->> 'instagram' = 'pat.dances',
    'the pass shows the profile settings: ' || p::text);
END;
$$;
RESET ROLE;
SELECT test_support.assert_true(
  (SELECT public_profile_card('B0000006') = '{"name": "Pat the Buyer", "photo_url": null, "bio": null, "instagram": "pat.dances", "website": null, "team": "Piroufae"}'::jsonb)
  AND (SELECT name = 'Pat the Buyer' FROM public.public_profile('B0000006')),
  'the public card and the schema-2 profile show the public name, the card the team');
SELECT test_support.assert_true(
  (SELECT name = 'Pat Buyer' FROM public.attendees WHERE id = test_support.person('Pat Buyer')),
  'the desk keeps the ticket name');
SET ROLE anon;
SELECT test_support.assert_true(public.public_profile_card('b0000006') ->> 'team' = 'Piroufae', 'anyone with the band reads the card (lower-case id too)');
RESET ROLE;
-- Clearing: empty name falls back to the ticket name, empty Instagram removes it; off hides it.
SET ROLE authenticated;
SELECT test_support.act('b0000000-0000-4000-8000-000000000002', false);
SELECT public.update_my_profile(NULL, '', '@');
RESET ROLE;
SELECT test_support.assert_true(
  (SELECT public_profile_card('B0000006') ->> 'name' = 'Pat Buyer' AND public_profile_card('B0000006') ->> 'instagram' IS NULL),
  'an empty name falls back to the ticket name; an empty handle clears Instagram; p_public null keeps it public');
SET ROLE authenticated;
SELECT test_support.act('b0000000-0000-4000-8000-000000000002', false);
SELECT public.update_my_profile(false, 'Pat', NULL);
RESET ROLE;
SELECT test_support.assert_true(public.public_profile_card('B0000006') IS NULL AND NOT EXISTS (SELECT 1 FROM public.public_profile('B0000006')),
  'switching the profile off hides it everywhere');
-- Organizers still cannot publish anyone.
SET ROLE authenticated;
SELECT test_support.act_org();
SELECT test_support.assert_denied(format('UPDATE public.attendees SET profile_public = true WHERE id = %L', test_support.person('Pat Buyer')));
RESET ROLE;

-- ── Personal points: only organizers award them; only the person sees the total ──
SET ROLE authenticated;
SELECT test_support.act('b0000000-0000-4000-8000-000000000002', false);
SELECT test_support.assert_error(format('SELECT public.award_points(%L, 5)', test_support.person('Pat Buyer')), '42501', 'organizers only');
SELECT test_support.assert_true((SELECT count(*) = 0 FROM public.points_awards), 'an attendee reads no awards');
SELECT test_support.act_org();
SELECT test_support.assert_error(format('SELECT public.award_points(%L, 0)', test_support.person('Pat Buyer')), '22023', 'bad_points');
SELECT test_support.assert_error(format('SELECT public.award_points(%L, 5000)', test_support.person('Pat Buyer')), '22023', 'bad_points');
SELECT test_support.assert_true(public.award_points(test_support.person('Pat Buyer'), 10, '  Battle   round 1 ') = 10, 'the award returns the new total');
SELECT test_support.assert_true(public.award_points(test_support.person('Pat Buyer'), -3) = 7, 'points can be taken back');
SELECT test_support.assert_denied($q$INSERT INTO public.points_awards (attendee_id, points) VALUES ((SELECT id FROM public.attendees LIMIT 1), 1)$q$);
DELETE FROM public.points_awards WHERE points = -3;
SELECT test_support.act('b0000000-0000-4000-8000-000000000002', false);
SELECT public.update_my_profile(true, 'Pat', NULL);
SELECT test_support.assert_true((public.my_festival_pass() -> 'pass' ->> 'points')::int = 10, 'the person sees their total (an undone award is gone)');
RESET ROLE;
SELECT test_support.assert_true(
  (SELECT reason = 'Battle round 1' FROM public.points_awards WHERE points = 10)
  AND NOT (public.public_profile_card('B0000006') ? 'points'),
  'the reason is tidied; the public profile never shows points');

SELECT 'app public profile (schema 16) tests passed';
