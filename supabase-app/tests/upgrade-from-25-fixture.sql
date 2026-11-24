-- A festival project at schema 25 (migrations 0001–0025 only): a public profile with a
-- website, from before the artist link image existed.
DO $$
BEGIN
  IF (SELECT max(version) FROM public.app_schema_version) IS DISTINCT FROM 25 THEN
    RAISE EXCEPTION 'upgrade fixture expects a schema-25 project';
  END IF;
END;
$$;
INSERT INTO public.attendees (name, wristband_id, profile_public, website)
  VALUES ('Artist Ana', 'B0000006', true, 'https://ana.example');
-- A House announcement (schema 25: kind 'team'). Re-running the whole setup.sql must not
-- fail when migration 0010 re-adds its narrower kind check (info/schedule/urgent) ahead of
-- 0025 widening it again — that check is now `not valid`, so this row is not re-rejected.
INSERT INTO public.announcements (title, kind, team, team_keys)
  VALUES ('House cheer', 'team', 'Reds', ARRAY['reds']);
