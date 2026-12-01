-- A festival project at schema 38 (migrations 0001–0038 only): a published vote question,
-- from before surveys existed.
DO $$
BEGIN
  IF (SELECT max(version) FROM public.app_schema_version) IS DISTINCT FROM 38 THEN
    RAISE EXCEPTION 'upgrade fixture expects a schema-38 project';
  END IF;
END;
$$;
INSERT INTO public.pool_questions (poll_id, kind, points) VALUES ('choreo', 'vote', 0);
INSERT INTO public.pool_options (poll_id, option_id, points, team) VALUES ('choreo', 'mischief', 0, 'spinvokers');
