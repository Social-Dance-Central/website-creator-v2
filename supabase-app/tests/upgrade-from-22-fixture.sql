-- A festival project at schema 22 (migrations 0001–0022 only): a ticket given to a friend
-- by an admin before door staff could.
DO $$
BEGIN
  IF (SELECT max(version) FROM public.app_schema_version) IS DISTINCT FROM 22 THEN
    RAISE EXCEPTION 'upgrade fixture expects a schema-22 project';
  END IF;
END;
$$;
INSERT INTO public.app_organizers (email, role) VALUES ('org@fest.test', 'admin'), ('door1@fest.test', 'door');
INSERT INTO public.attendees (name, assigned_email) VALUES ('Fay Friend', 'fay@fest.test');
