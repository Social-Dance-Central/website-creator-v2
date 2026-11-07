-- A festival project at schema 16 (migrations 0001–0016 only): an attendee whose account
-- linked by email, before only admins could unlink.
DO $$
BEGIN
  IF (SELECT max(version) FROM public.app_schema_version) IS DISTINCT FROM 16 THEN
    RAISE EXCEPTION 'upgrade fixture expects a schema-16 project';
  END IF;
  IF to_regprocedure('public.unlink_my_pass()') IS NULL THEN
    RAISE EXCEPTION 'a schema-16 project has the attendee unlink';
  END IF;
END;
$$;
INSERT INTO public.attendees (name, email, team) VALUES ('Lia Legacy', 'lia@fest.test', 'Piroufae');
INSERT INTO public.app_organizers (email) VALUES ('org@fest.test');
