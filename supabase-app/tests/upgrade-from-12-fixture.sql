-- A festival project at schema 12 (migrations 0001–0012 only), before scores were
-- published in one transaction: an organizer, and a scoreboard published the old way
-- (the editor's separate requests: upsert, delete the teams that left, re-insert the
-- meta row). scripts/test-db-security.sh then runs the full setup.sql and
-- upgrade-from-12.sql.
DO $$
BEGIN
  IF (SELECT max(version) FROM public.app_schema_version) IS DISTINCT FROM 12 THEN
    RAISE EXCEPTION 'upgrade fixture expects a schema-12 project';
  END IF;
  IF to_regprocedure('public.publish_live_scores(jsonb)') IS NOT NULL THEN
    RAISE EXCEPTION 'fixture: a schema-12 project has no publish_live_scores';
  END IF;
END;
$$;
INSERT INTO auth.users (id, email, email_confirmed_at, is_anonymous) VALUES
  ('ec000000-0000-4000-8000-000000000001', 'org@fest.test', now(), false);
INSERT INTO public.app_organizers (email) VALUES ('org@fest.test');
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'ec000000-0000-4000-8000-000000000001', false),
       set_config('request.jwt.claims', '{"sub":"ec000000-0000-4000-8000-000000000001","email":"org@fest.test","is_anonymous":false,"amr":[{"method":"otp","timestamp":1}]}', false);
INSERT INTO public.live_scores (team_id, points) VALUES ('red', 10), ('blue', 4)
  ON CONFLICT (team_id) DO UPDATE SET points = excluded.points;
DELETE FROM public.live_scores WHERE team_id NOT IN ('red', 'blue');
DELETE FROM public.live_scores_meta WHERE id = 1;
INSERT INTO public.live_scores_meta (id) VALUES (1);
RESET ROLE;
UPDATE public.live_scores_meta SET updated_at = '2026-11-01T18:00:00Z';
