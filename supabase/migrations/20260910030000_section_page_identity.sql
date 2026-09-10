-- A section's page is part of its identity. Moves use a new section ID and an
-- explicit deletion, preventing direct updates from orphaning the old tree.
BEGIN;
CREATE FUNCTION public.protect_section_page_identity() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.page_id IS DISTINCT FROM OLD.page_id THEN
    RAISE EXCEPTION 'Sections cannot change page identity; copy with a new ID instead' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER section_page_identity BEFORE UPDATE OF page_id ON public.sections
FOR EACH ROW EXECUTE FUNCTION public.protect_section_page_identity();
COMMIT;
