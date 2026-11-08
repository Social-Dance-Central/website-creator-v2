-- A festival project at schema 20 (migrations 0001–0020 only): an admin, two staff team
-- members and a points award given by hand.
DO $$
BEGIN
  IF (SELECT max(version) FROM public.app_schema_version) IS DISTINCT FROM 20 THEN
    RAISE EXCEPTION 'upgrade fixture expects a schema-20 project';
  END IF;
END;
$$;
INSERT INTO public.app_organizers (email, role) VALUES ('org@fest.test', 'admin'), ('door1@fest.test', 'staff'), ('door2@fest.test', 'staff');
INSERT INTO public.attendees (name, email) VALUES ('Lia Legacy', 'lia@fest.test');
INSERT INTO public.points_awards (attendee_id, points, reason, client_ref)
SELECT id, 7, 'Battle', 'd0000000-0000-4000-8000-000000000001' FROM public.attendees WHERE name = 'Lia Legacy';
