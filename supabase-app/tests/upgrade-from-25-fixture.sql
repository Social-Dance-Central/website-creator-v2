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
