-- A festival project at schema 31 (migrations 0001–0031 only): a team and a chosen
-- class-points value, from before attendee poll votes existed.
DO $$
BEGIN
  IF (SELECT max(version) FROM public.app_schema_version) IS DISTINCT FROM 31 THEN
    RAISE EXCEPTION 'upgrade fixture expects a schema-31 project';
  END IF;
END;
$$;
INSERT INTO public.app_organizers (email, role) VALUES
  ('upg-admin@fest.test', 'admin'), ('upg-score@fest.test', 'score');
UPDATE public.points_settings SET class_points = 7 WHERE id;
