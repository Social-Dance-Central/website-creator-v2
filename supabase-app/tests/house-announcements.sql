-- House announcements (schema 25), against REAL PostgreSQL. Runs after scoring.sql in the
-- same database and reuses its helpers. Its own people: Hana (Casa Fuego, by its short
-- name), Ivo (Casa Fuego, by its full name, upper-cased), Jun (Casa Agua) and a phone
-- without an account.
INSERT INTO auth.users (id, email, email_confirmed_at, is_anonymous, raw_user_meta_data) VALUES
  ('b0000000-0000-4000-8000-000000000040', 'hana@house.test', now(), false, '{}'),
  ('b0000000-0000-4000-8000-000000000041', 'ivo@house.test', now(), false, '{}'),
  ('b0000000-0000-4000-8000-000000000042', 'jun@house.test', now(), false, '{}'),
  ('b0000000-0000-4000-8000-000000000043', NULL, NULL, true, '{}');
INSERT INTO public.attendees (name, user_id, team) VALUES
  ('Hana House', 'b0000000-0000-4000-8000-000000000040', 'Fuego'),
  ('Ivo House', 'b0000000-0000-4000-8000-000000000041', ' CASA FUEGO '),
  ('Jun House', 'b0000000-0000-4000-8000-000000000042', 'Agua');
INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth) VALUES
  ('b0000000-0000-4000-8000-000000000040', 'https://fcm.googleapis.com/fcm/send/hana', 'p', 'x'),
  ('b0000000-0000-4000-8000-000000000041', 'https://web.push.apple.com/ivo', 'p', 'x'),
  ('b0000000-0000-4000-8000-000000000042', 'https://fcm.googleapis.com/fcm/send/jun', 'p', 'x'),
  ('b0000000-0000-4000-8000-000000000043', 'https://fcm.googleapis.com/fcm/send/anon', 'p', 'x');

DO $$
BEGIN
  PERFORM test_support.assert_true(
    NOT has_function_privilege('anon', 'public.team_push_subscriptions(text[])', 'EXECUTE')
    AND NOT has_function_privilege('authenticated', 'public.team_push_subscriptions(text[])', 'EXECUTE')
    AND has_function_privilege('service_role', 'public.team_push_subscriptions(text[])', 'EXECUTE'),
    'only the app server lists a house''s push subscriptions');
  PERFORM test_support.assert_true(
    has_column_privilege('authenticated', 'public.announcements', 'team', 'INSERT,UPDATE')
    AND has_column_privilege('authenticated', 'public.announcements', 'team_only', 'INSERT,UPDATE')
    AND NOT has_column_privilege('anon', 'public.announcements', 'team_only', 'INSERT,UPDATE'),
    'organizers write the house columns; anon never does');
END;
$$;

-- An organizer writes one house announcement to everyone and one to Casa Fuego only.
SET ROLE authenticated;
SELECT test_support.act_org();
INSERT INTO public.announcements (title, kind, team, team_color, team_keys, team_only) VALUES
  ('Fuego wins round 1', 'team', 'Fuego', '#E5484D', ARRAY['fuego', 'casa fuego'], false),
  ('Fuego: meet at the bar', 'team', 'Fuego', 'hsl(4 80% 50%)', ARRAY['fuego', 'casa fuego'], true);
-- The rules of the columns.
SELECT test_support.assert_error($q$INSERT INTO public.announcements (title, kind) VALUES ('no house', 'team')$q$, '23514', NULL);
SELECT test_support.assert_error($q$INSERT INTO public.announcements (title, kind, team) VALUES ('house on info', 'info', 'Fuego')$q$, '23514', NULL);
SELECT test_support.assert_error($q$INSERT INTO public.announcements (title, kind, team, team_color) VALUES ('bad colour', 'team', 'Fuego', 'red;background:url(x)')$q$, '23514', NULL);
SELECT test_support.assert_error($q$INSERT INTO public.announcements (title, kind, team, team_only) VALUES ('nobody', 'team', 'Fuego', true)$q$, '23514', NULL);
SELECT test_support.assert_error($q$INSERT INTO public.announcements (title, team_only) VALUES ('only info', true)$q$, '23514', NULL);
SELECT test_support.assert_true(
  (SELECT count(*) = 2 FROM public.announcements WHERE kind = 'team'), 'organizers read every house announcement');

-- Members read the team-only one, whichever name their team goes by; nobody else does.
SELECT test_support.act('b0000000-0000-4000-8000-000000000040', false);
SELECT test_support.assert_true(
  (SELECT count(*) = 2 FROM public.announcements WHERE kind = 'team'), 'Hana (Fuego) reads both');
SELECT test_support.act('b0000000-0000-4000-8000-000000000041', false);
SELECT test_support.assert_true(
  EXISTS (SELECT 1 FROM public.announcements WHERE title = 'Fuego: meet at the bar'), 'Ivo (CASA FUEGO) reads the house-only one');
SELECT test_support.act('b0000000-0000-4000-8000-000000000042', false);
SELECT test_support.assert_true(
  (SELECT array_agg(title) FROM public.announcements WHERE kind = 'team') = ARRAY['Fuego wins round 1'],
  'Jun (Agua) reads only the one to everyone');
SELECT test_support.assert_true(NOT public.app_in_team(ARRAY['fuego']), 'Jun is not in Fuego');
SELECT test_support.act('b0000000-0000-4000-8000-000000000043', true);
SELECT test_support.assert_true(
  NOT EXISTS (SELECT 1 FROM public.announcements WHERE title = 'Fuego: meet at the bar'), 'a phone without an account never reads it');
SELECT test_support.assert_denied($q$SELECT * FROM public.team_push_subscriptions(ARRAY['fuego'])$q$);
RESET ROLE;
SET ROLE anon;
SELECT test_support.assert_true(
  (SELECT count(*) = 1 FROM public.announcements WHERE kind = 'team'), 'anon reads only the one to everyone');
RESET ROLE;

-- The app server: the push subscriptions of Casa Fuego's members, and nobody else's.
SET ROLE service_role;
SELECT test_support.assert_true(
  (SELECT array_agg(endpoint ORDER BY endpoint) FROM public.team_push_subscriptions(ARRAY['fuego', 'casa fuego']))
    = ARRAY['https://fcm.googleapis.com/fcm/send/hana', 'https://web.push.apple.com/ivo'],
  'the house''s subscriptions are its members'' phones');
SELECT test_support.assert_true(
  NOT EXISTS (SELECT 1 FROM public.team_push_subscriptions(ARRAY['nobody'])), 'an unknown house has no phones');
RESET ROLE;

DELETE FROM public.announcements WHERE kind = 'team';
DELETE FROM public.push_subscriptions WHERE user_id IN (
  'b0000000-0000-4000-8000-000000000040', 'b0000000-0000-4000-8000-000000000041',
  'b0000000-0000-4000-8000-000000000042', 'b0000000-0000-4000-8000-000000000043');
SELECT 'house announcement tests passed';
