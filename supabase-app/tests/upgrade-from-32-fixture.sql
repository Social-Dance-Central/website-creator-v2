-- A festival project at schema 32 (migrations 0001–0032 only): a team with an admin and a
-- door_score member, a chosen class-points value, and a special event, from before a special
-- event could let the score team give its points.
DO $$
BEGIN
  IF (SELECT max(version) FROM public.app_schema_version) IS DISTINCT FROM 32 THEN
    RAISE EXCEPTION 'upgrade fixture expects a schema-32 project';
  END IF;
END;
$$;
INSERT INTO public.app_organizers (email, role) VALUES
  ('upg-admin@fest.test', 'admin'), ('upg-doorscore@fest.test', 'door_score');
UPDATE public.points_settings SET class_points = 7 WHERE id;
INSERT INTO public.points_events (name, points) VALUES ('Old Battle', 20);
