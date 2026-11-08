-- A festival project at schema 18 (migrations 0001–0018 only): a ticket a buyer gave to a
-- friend's email, before admins could change it.
DO $$
BEGIN
  IF (SELECT max(version) FROM public.app_schema_version) IS DISTINCT FROM 18 THEN
    RAISE EXCEPTION 'upgrade fixture expects a schema-18 project';
  END IF;
END;
$$;
INSERT INTO public.attendees (name, email, assigned_email, assigned_at) VALUES ('Lia Legacy', 'buyer@fest.test', 'lia@fest.test', now());
INSERT INTO public.app_organizers (email) VALUES ('org@fest.test');
