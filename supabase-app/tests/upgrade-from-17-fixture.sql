-- A festival project at schema 17 (migrations 0001–0017 only): a person bought with
-- someone else's email, before buyers could give tickets away.
DO $$
BEGIN
  IF (SELECT max(version) FROM public.app_schema_version) IS DISTINCT FROM 17 THEN
    RAISE EXCEPTION 'upgrade fixture expects a schema-17 project';
  END IF;
END;
$$;
INSERT INTO public.attendees (name, email, team) VALUES ('Lia Legacy', 'buyer@fest.test', 'Piroufae');
INSERT INTO public.app_organizers (email) VALUES ('org@fest.test');
