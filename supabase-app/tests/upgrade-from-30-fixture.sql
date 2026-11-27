-- A festival project at schema 30 (migrations 0001–0030 only): a team and a chosen
-- class-points value, from before attendee poll votes existed.
DO $$
BEGIN
  IF (SELECT max(version) FROM public.app_schema_version) IS DISTINCT FROM 30 THEN
    RAISE EXCEPTION 'upgrade fixture expects a schema-30 project';
  END IF;
END;
$$;
INSERT INTO public.app_organizers (email, role) VALUES
  ('upg-admin@fest.test', 'admin'), ('upg-score@fest.test', 'score');
UPDATE public.points_settings SET class_points = 7 WHERE id;
