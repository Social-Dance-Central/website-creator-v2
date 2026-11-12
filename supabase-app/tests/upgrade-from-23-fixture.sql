-- A festival project at schema 23 (migrations 0001–0023 only): a person in a team, before
-- team groups.
DO $$
BEGIN
  IF (SELECT max(version) FROM public.app_schema_version) IS DISTINCT FROM 23 THEN
    RAISE EXCEPTION 'upgrade fixture expects a schema-23 project';
  END IF;
END;
$$;
INSERT INTO public.app_organizers (email, role) VALUES ('org@fest.test', 'admin');
INSERT INTO public.attendees (name, team) VALUES ('Tom Team', 'Blue House');
