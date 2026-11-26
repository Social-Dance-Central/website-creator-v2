-- A festival project at schema 28 (migrations 0001–0028 only): a team with an admin, a door
-- and a score member, from before the Door + Score role.
DO $$
BEGIN
  IF (SELECT max(version) FROM public.app_schema_version) IS DISTINCT FROM 28 THEN
    RAISE EXCEPTION 'upgrade fixture expects a schema-28 project';
  END IF;
END;
$$;
INSERT INTO public.app_organizers (email, role) VALUES
  ('upg-admin@fest.test', 'admin'), ('upg-door@fest.test', 'door'), ('upg-score@fest.test', 'score');
