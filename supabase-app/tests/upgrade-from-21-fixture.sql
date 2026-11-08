-- A festival project at schema 21 (migrations 0001–0021 only): a class scored before the
-- scanning time existed.
DO $$
BEGIN
  IF (SELECT max(version) FROM public.app_schema_version) IS DISTINCT FROM 21 THEN
    RAISE EXCEPTION 'upgrade fixture expects a schema-21 project';
  END IF;
END;
$$;
INSERT INTO public.app_organizers (email, role) VALUES ('org@fest.test', 'admin'), ('score1@fest.test', 'score');
INSERT INTO public.attendees (name, wristband_id) VALUES ('Lia Legacy', 'SC0RE021');
INSERT INTO public.points_awards (attendee_id, points, reason, kind, session_ref, room, slot_start, slot_end)
SELECT id, 10, 'Room A · Bachata 1', 'class', 'sched/s1', 'Room A', '2026-01-10 10:00+01', '2026-01-10 11:00+01' FROM public.attendees WHERE name = 'Lia Legacy';
