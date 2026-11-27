-- A festival project at schema 29 (migrations 0001–0029 only): a team with an admin and a
-- score member, and a chosen class-points value, from before per-session class points.
DO $$
BEGIN
  IF (SELECT max(version) FROM public.app_schema_version) IS DISTINCT FROM 29 THEN
    RAISE EXCEPTION 'upgrade fixture expects a schema-29 project';
  END IF;
END;
$$;
-- A door_score member (schema 29): the full setup.sql re-run must not re-validate this row
-- against the schema-16/21 role sets, which predate door_score.
INSERT INTO public.app_organizers (email, role) VALUES
  ('upg-admin@fest.test', 'admin'), ('upg-score@fest.test', 'score'), ('upg-doorscore@fest.test', 'door_score');
UPDATE public.points_settings SET class_points = 7 WHERE id;
