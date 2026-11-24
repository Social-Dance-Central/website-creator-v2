-- After upgrade-from-25-fixture.sql and the full setup.sql (run twice): upgrading a live
-- schema-25 festival project to schema 26 (an artist's link image on the public profile).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.app_schema_version WHERE version = 26) THEN
    RAISE EXCEPTION 'upgrade did not record schema 26';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'attendees' AND column_name = 'link_image_url'
  ) THEN
    RAISE EXCEPTION 'link_image_url column is missing';
  END IF;
  -- The existing public profile keeps its website and now carries a (null) link_image.
  IF NOT (public.public_profile_card('B0000006') ? 'link_image')
     OR public.public_profile_card('B0000006') ->> 'link_image' IS NOT NULL
     OR public.public_profile_card('B0000006') ->> 'website' <> 'https://ana.example' THEN
    RAISE EXCEPTION 'the card does not return the new link_image next to the website';
  END IF;
  -- Once set, the card returns the artist's link image.
  UPDATE public.attendees SET link_image_url = 'https://img.example/ana.png' WHERE wristband_id = 'B0000006';
  IF public.public_profile_card('B0000006') ->> 'link_image' <> 'https://img.example/ana.png' THEN
    RAISE EXCEPTION 'the card does not return the stored link image';
  END IF;
  -- The pre-existing House announcement (kind 'team') survived re-running setup.sql: migration
  -- 0010's narrower kind check is `not valid`, so it does not re-reject it before 0025 widens it.
  IF NOT EXISTS (SELECT 1 FROM public.announcements WHERE kind = 'team' AND title = 'House cheer') THEN
    RAISE EXCEPTION 'the House announcement did not survive the setup.sql re-run';
  END IF;
END;
$$;
SELECT 'app schema upgrade (25 → 26) tests passed';
