-- A festival project at schema 15 (migrations 0001–0015 only), before attendees ran their own
-- profile: one attendee whose profile was made public by hand (the SQL editor) and who wears a band.
DO $$
BEGIN
  IF (SELECT max(version) FROM public.app_schema_version) IS DISTINCT FROM 15 THEN
    RAISE EXCEPTION 'upgrade fixture expects a schema-15 project';
  END IF;
END;
$$;
INSERT INTO public.attendees (name, wristband_id, profile_public, instagram, team) VALUES ('Lia Legacy', '7K3M9QX2', true, 'lia.dances', 'Piroufae');
INSERT INTO public.app_organizers (email) VALUES ('org@fest.test');
