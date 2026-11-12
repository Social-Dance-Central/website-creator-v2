-- A festival project at schema 24 (migrations 0001–0024 only): announcements of every
-- type that existed then.
DO $$
BEGIN
  IF (SELECT max(version) FROM public.app_schema_version) IS DISTINCT FROM 24 THEN
    RAISE EXCEPTION 'upgrade fixture expects a schema-24 project';
  END IF;
END;
$$;
INSERT INTO public.announcements (title, kind) VALUES ('Doors open', 'info'), ('Room 2 is closed', 'urgent');
