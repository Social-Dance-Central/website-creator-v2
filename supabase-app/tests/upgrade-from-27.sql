-- After upgrade-from-27-fixture.sql and the full setup.sql (run twice): upgrading a live
-- schema-27 festival project to schema 28 (a special event can be repeatable).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.app_schema_version WHERE version = 28) THEN
    RAISE EXCEPTION 'upgrade did not record schema 28';
  END IF;
  -- The new flags exist and an event from before the upgrade stays once-only.
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'points_events' AND column_name = 'repeatable') THEN
    RAISE EXCEPTION 'points_events.repeatable is missing';
  END IF;
  IF (SELECT repeatable FROM public.points_events WHERE id = '99999999-9999-4999-8999-999999999999') IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'an existing event should default to once-only';
  END IF;
  IF (SELECT event_repeatable FROM public.points_awards WHERE event_id = '99999999-9999-4999-8999-999999999999') IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'an existing event award should be once-only';
  END IF;
  -- The once-per-person guard still blocks a second once-only award for the same person.
  BEGIN
    INSERT INTO public.points_awards (attendee_id, points, reason, kind, event_id, event_repeatable)
    SELECT id, 7, 'Old Battle', 'event', '99999999-9999-4999-8999-999999999999', false FROM public.attendees WHERE wristband_id = 'BAND0001';
    RAISE EXCEPTION 'a second once-only award was allowed';
  EXCEPTION
    WHEN unique_violation THEN NULL;
  END;
  -- A repeatable award for the same person and event is allowed (many of them).
  INSERT INTO public.points_awards (attendee_id, points, reason, kind, event_id, event_repeatable)
  SELECT id, 7, 'Old Battle', 'event', '99999999-9999-4999-8999-999999999999', true FROM public.attendees WHERE wristband_id = 'BAND0001';
  INSERT INTO public.points_awards (attendee_id, points, reason, kind, event_id, event_repeatable)
  SELECT id, 7, 'Old Battle', 'event', '99999999-9999-4999-8999-999999999999', true FROM public.attendees WHERE wristband_id = 'BAND0001';
END;
$$;
SELECT 'app schema upgrade (27 → 28) tests passed';
