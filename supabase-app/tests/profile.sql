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
  (SELECT public_profile_card('B0000006') = '{"name": "Pat the Buyer", "photo_url": null, "bio": null, "instagram": "pat.dances", "website": null, "link_image": null, "team": "Piroufae"}'::jsonb)
  AND (SELECT name = 'Pat the Buyer' FROM public.public_profile('B0000006')),
  'the public card and the schema-2 profile show the public name, the card the team');
-- Schema 26: the organizer sets the artist link box (image + webpage); the card returns both.
UPDATE public.attendees SET website = 'https://pat.example', link_image_url = 'https://img.example/pat.png'
  WHERE wristband_id = 'B0000006';
SELECT test_support.assert_true(
  public.public_profile_card('B0000006') ->> 'website' = 'https://pat.example'
  AND public.public_profile_card('B0000006') ->> 'link_image' = 'https://img.example/pat.png',
  'the card returns the artist link image and its webpage');
UPDATE public.attendees SET website = NULL, link_image_url = NULL WHERE wristband_id = 'B0000006';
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
-- Schema 20: the phone's id for an award makes a retry count once.
SELECT test_support.assert_true(public.award_points(test_support.person('Pat Buyer'), 5, NULL, 'c0000000-0000-4000-8000-000000000001') = 12, 'a queued award adds once');
SELECT test_support.assert_true(public.award_points(test_support.person('Pat Buyer'), 5, NULL, 'c0000000-0000-4000-8000-000000000001') = 12, 'the same award sent again adds nothing');
DELETE FROM public.points_awards WHERE client_ref IS NOT NULL;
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

-- ── Admins and door staff ────────────────────────────────────────────────────────
INSERT INTO auth.users (id, email, email_confirmed_at, is_anonymous) VALUES
  ('b0000000-0000-4000-8000-000000000013', 'door@fest.test', now(), false);
SELECT test_support.assert_true(
  (SELECT role = 'admin' FROM public.app_organizers WHERE email = 'org@fest.test'), 'existing organizers are admins');
SET ROLE authenticated;
SELECT test_support.act('b0000000-0000-4000-8000-000000000013', false);
SELECT test_support.assert_true(public.my_organizer_role() IS NULL, 'not on the team yet');
SELECT test_support.act_org();
SELECT test_support.assert_true(public.my_organizer_role() = 'admin', 'the organizer is an admin');
SELECT test_support.assert_error($q$SELECT public.set_organizer('nope', 'door')$q$, '22023', 'bad_email');
SELECT test_support.assert_error($q$SELECT public.set_organizer('door@fest.test', 'owner')$q$, '22023', 'bad_role');
-- 'staff' (apps published before schema 21) still means door.
SELECT public.set_organizer(' Door@Fest.test ', 'staff');
SELECT test_support.assert_true((SELECT count(*) = 1 FROM public.organizer_team() WHERE email = 'door@fest.test' AND role = 'door'), 'the admin added door staff');
-- Door: the entrance only.
SELECT test_support.act('b0000000-0000-4000-8000-000000000013', false);
SELECT test_support.assert_true(public.my_organizer_role() = 'door' AND NOT public.is_app_organizer() AND public.is_app_staff() AND NOT public.is_app_scorer(), 'door is door, not admin or score');
SELECT test_support.assert_true(
  (SELECT count(*) > 0 FROM public.attendees) AND (SELECT count(*) > 0 FROM public.tickets) AND (SELECT count(*) > 0 FROM public.wristband_codes)
  AND (SELECT count(*) > 0 FROM public.wristband_blocks) AND (SELECT count(*) > 0 FROM public.wristband_events),
  'staff read people, tickets, codes, blocks and band history');
SELECT test_support.assert_true((public.assign_wristband(test_support.person('Gina Guest'), 'D00R0001') ->> 'wristband_id') = 'D00R0001', 'staff attach a wristband');
SELECT test_support.assert_true((SELECT count(*) = 0 FROM public.points_awards), 'staff read no points');
SELECT test_support.assert_denied($q$INSERT INTO public.attendees (name) VALUES ('Walk In')$q$);
DELETE FROM public.attendees WHERE name = 'Gina Guest';
UPDATE public.attendees SET notes = 'staff note' WHERE name = 'Gina Guest';
SELECT test_support.assert_error(format('SELECT public.award_points(%L, 1)', test_support.person('Gina Guest')), '42501', 'organizers only');
SELECT test_support.assert_error($q$SELECT public.import_tickets('tickettailor', '[]'::jsonb)$q$, '42501', 'organizers only');
SELECT test_support.assert_error($q$SELECT public.report_wristband('D00R0001', 'lost')$q$, '42501', 'organizers only');
SELECT test_support.assert_error(format('SELECT public.organizer_unlink_account(%L)', test_support.person('Gina Guest')), '42501', 'organizers only');
-- Door staff give a ticket only to a person without an app account (schema 23; the rest in friends.sql).
SELECT test_support.assert_error(format('SELECT public.organizer_set_assigned_email(%L, %L)', test_support.person('Gina Guest'), 'g@fest.test'), '42501', 'already_linked');
SELECT test_support.assert_error($q$SELECT public.set_organizer('door@fest.test', 'admin')$q$, '42501', 'organizers only');
SELECT test_support.assert_denied($q$INSERT INTO public.announcements (title) VALUES ('from staff')$q$);
-- A password session for the staff address is nobody.
SELECT test_support.act_amr('b0000000-0000-4000-8000-000000000013', false, '[{"method": "password", "timestamp": 1}]'::jsonb);
SELECT test_support.assert_true(public.my_organizer_role() IS NULL AND (SELECT count(*) = 0 FROM public.attendees), 'a password session is not staff');
RESET ROLE;
SELECT test_support.assert_true(
  (SELECT notes IS DISTINCT FROM 'staff note' FROM public.attendees WHERE name = 'Gina Guest'),
  'staff deleted and edited nobody');
-- The last admin stays (rls.sql's other listed addresses become door staff for this).
UPDATE public.app_organizers SET role = 'door' WHERE email IN ('pending@fest.test', 'anon-listed@fest.test');
SET ROLE authenticated;
SELECT test_support.act_org();
SELECT test_support.assert_error($q$SELECT public.set_organizer('org@fest.test', 'door')$q$, '23514', 'last_admin');
SELECT test_support.assert_error($q$SELECT public.set_organizer('org@fest.test', 'score')$q$, '23514', 'last_admin');
SELECT test_support.assert_error($q$SELECT public.remove_organizer('org@fest.test')$q$, '23514', 'last_admin');
SELECT public.set_organizer('door@fest.test', 'admin');
SELECT public.set_organizer('org@fest.test', 'door');
SELECT test_support.assert_true(public.my_organizer_role() = 'door', 'with another admin, an admin may step down');
RESET ROLE;
UPDATE public.app_organizers SET role = 'admin' WHERE email = 'org@fest.test';
SET ROLE authenticated;
SELECT test_support.act_org();
SELECT public.remove_organizer('door@fest.test');
SELECT test_support.assert_true((SELECT count(*) = 0 FROM public.organizer_team() WHERE email = 'door@fest.test'), 'the admin removed a team member');
RESET ROLE;

SELECT 'app public profile (schema 16) tests passed';
