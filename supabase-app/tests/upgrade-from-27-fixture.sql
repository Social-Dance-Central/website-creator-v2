-- A festival project at schema 27 (migrations 0001–0027 only): a once-only special event
-- that already gave a person its points, from before events could be repeatable.
DO $$
BEGIN
  IF (SELECT max(version) FROM public.app_schema_version) IS DISTINCT FROM 27 THEN
    RAISE EXCEPTION 'upgrade fixture expects a schema-27 project';
  END IF;
END;
$$;
INSERT INTO public.attendees (name, wristband_id) VALUES ('Upg Dancer', 'BAND0001');
INSERT INTO public.points_events (id, name, points) VALUES ('99999999-9999-4999-8999-999999999999', 'Old Battle', 7);
INSERT INTO public.points_awards (attendee_id, points, reason, kind, event_id)
  SELECT id, 7, 'Old Battle', 'event', '99999999-9999-4999-8999-999999999999' FROM public.attendees WHERE wristband_id = 'BAND0001';
