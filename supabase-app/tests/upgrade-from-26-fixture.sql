-- A festival project at schema 26 (migrations 0001–0026 only): a team already on the live
-- scoreboard, from before an admin could add team points in the app.
DO $$
BEGIN
  IF (SELECT max(version) FROM public.app_schema_version) IS DISTINCT FROM 26 THEN
    RAISE EXCEPTION 'upgrade fixture expects a schema-26 project';
  END IF;
END;
$$;
INSERT INTO public.live_scores (team_id, points) VALUES ('reds', 12);
