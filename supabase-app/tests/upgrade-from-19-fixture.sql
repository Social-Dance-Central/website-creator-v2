-- A festival project at schema 19 (migrations 0001–0019 only): a points award given before
-- awards carried the phone's id.
DO $$
BEGIN
  IF (SELECT max(version) FROM public.app_schema_version) IS DISTINCT FROM 19 THEN
    RAISE EXCEPTION 'upgrade fixture expects a schema-19 project';
  END IF;
END;
$$;
INSERT INTO public.attendees (name, email) VALUES ('Lia Legacy', 'lia@fest.test');
INSERT INTO public.points_awards (attendee_id, points, reason) SELECT id, 7, 'Battle' FROM public.attendees WHERE name = 'Lia Legacy';
INSERT INTO public.app_organizers (email) VALUES ('org@fest.test');
