-- A-45: validate persisted routes at transaction completion, allowing moves and
-- parent/child inserts in either order inside the versioned save transaction.
BEGIN;
ALTER TABLE pages_v2 ADD CONSTRAINT pages_v2_status_check CHECK (status IN ('draft','published')) NOT VALID;

CREATE FUNCTION public.validate_page_navigation() RETURNS trigger LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE pid uuid; row_data record; parent uuid; visited uuid[]; depth integer;
BEGIN
  pid := CASE WHEN TG_OP = 'DELETE' THEN OLD.page_id ELSE NEW.page_id END;
  -- A parent page deletion cascades; nothing remains to validate.
  IF NOT EXISTS (SELECT 1 FROM pages_v2 WHERE id = pid) THEN RETURN NULL; END IF;
  IF EXISTS (
    SELECT 1 FROM sections WHERE page_id = pid
      AND (design->>'navigation_mode' = 'page' OR
        (design->>'navigation_mode' = 'hidden' AND design->>'hidden_location' = 'page'))
    GROUP BY lower(trim(design->>'page_slug')) HAVING count(*) > 1
  ) THEN RAISE EXCEPTION 'Page route slugs must be unique' USING ERRCODE = '23514'; END IF;
  FOR row_data IN SELECT * FROM sections WHERE page_id = pid LOOP
    IF row_data.design->>'navigation_mode' = 'page' OR
       (row_data.design->>'navigation_mode' = 'hidden' AND row_data.design->>'hidden_location' = 'page') THEN
      IF COALESCE(row_data.design->>'page_slug','') !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
         OR row_data.design->>'page_slug' IN ('blog','api','assets','media','edit','sign-in','auth','p') THEN
        RAISE EXCEPTION 'Invalid or reserved page route slug' USING ERRCODE = '23514';
      END IF;
    END IF;
    -- Both navigation parents and hidden content assignments must target the same page.
    FOREACH parent IN ARRAY ARRAY[NULLIF(row_data.design->>'parent_section_id','')::uuid,
                                 NULLIF(row_data.design->>'hidden_parent_id','')::uuid] LOOP
      IF parent IS NOT NULL AND (parent = row_data.id OR NOT EXISTS (
        SELECT 1 FROM sections WHERE id = parent AND page_id = pid
      )) THEN RAISE EXCEPTION 'Invalid page parent' USING ERRCODE = '23514'; END IF;
    END LOOP;
    visited := ARRAY[row_data.id]; depth := 0;
    parent := NULLIF(row_data.design->>'parent_section_id','')::uuid;
    WHILE parent IS NOT NULL LOOP
      depth := depth + 1;
      IF parent = ANY(visited) OR depth > 4 THEN
        RAISE EXCEPTION 'Page tree contains a cycle or exceeds five levels' USING ERRCODE = '23514';
      END IF;
      visited := array_append(visited,parent);
      SELECT NULLIF(design->>'parent_section_id','')::uuid INTO parent FROM sections WHERE id = parent AND page_id = pid;
    END LOOP;
  END LOOP;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER page_navigation_valid AFTER INSERT OR UPDATE OR DELETE ON sections
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.validate_page_navigation();
COMMIT;
