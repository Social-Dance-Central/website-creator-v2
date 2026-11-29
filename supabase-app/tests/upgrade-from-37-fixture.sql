-- A festival project at schema 37 (migrations 0001–0037 only): a published quiz question with
-- its option weights, from before votes and per-option teams existed.
DO $$
BEGIN
  IF (SELECT max(version) FROM public.app_schema_version) IS DISTINCT FROM 37 THEN
    RAISE EXCEPTION 'upgrade fixture expects a schema-37 project';
  END IF;
END;
$$;
INSERT INTO public.pool_questions (poll_id, kind, points, explanation) VALUES ('quiz', 'choice', 1, 'Because.');
INSERT INTO public.pool_options (poll_id, option_id, points) VALUES ('quiz', 'right', 1), ('quiz', 'wrong', 0);
