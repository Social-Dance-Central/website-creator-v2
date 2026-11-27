-- A festival project at schema 33 (migrations 0001–0033 only): people on a team who already
-- scanned points, and a team scoreboard total from an admin add, from before a team's score
-- included its members' points.
DO $$
BEGIN
  IF (SELECT max(version) FROM public.app_schema_version) IS DISTINCT FROM 33 THEN
    RAISE EXCEPTION 'upgrade fixture expects a schema-33 project';
  END IF;
END;
$$;
INSERT INTO public.attendees (name, team) VALUES ('Upg Dancer', 'Eledancers'), ('Upg Friend', 'eledancers'), ('Upg Solo', NULL);
INSERT INTO public.points_awards (attendee_id, points, reason)
SELECT id, 4, 'Class' FROM public.attendees WHERE name IN ('Upg Dancer', 'Upg Friend', 'Upg Solo');
INSERT INTO public.live_scores (team_id, points) VALUES ('eledancers', 10);
INSERT INTO public.live_scores_meta (id, updated_at) VALUES (1, '2026-11-27T10:00:00Z')
  ON CONFLICT (id) DO UPDATE SET updated_at = excluded.updated_at;
