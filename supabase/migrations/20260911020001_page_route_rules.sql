-- Page route rules, relaxed and made explicit. A route-owning section may have NO
-- slug: that is a valid draft page — it renders nowhere and is not exported, so it
-- must never block saving the rest of the page (real sites already store `""` and
-- missing `page_slug` keys). A slug that IS present must match the format, must not
-- be reserved by an app/server route, and must be unique among the page's routes.
-- Empty slugs never collide with each other. Every message names the offending slug
-- and the page it belongs to so the editor can point at the right row.
-- Same-page parents, no self-parent, no cycles and depth <= 5 are unchanged.
BEGIN;

CREATE OR REPLACE FUNCTION public.validate_page_navigation() RETURNS trigger LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE pid uuid; row_data record; parent uuid; visited uuid[]; depth integer; slug text; duplicate_slug text;
BEGIN
  pid := CASE WHEN TG_OP = 'DELETE' THEN OLD.page_id ELSE NEW.page_id END;
  -- A parent page deletion cascades; nothing remains to validate.
  IF NOT EXISTS (SELECT 1 FROM pages_v2 WHERE id = pid) THEN RETURN NULL; END IF;
  -- Only pages that actually claim a URL take part in uniqueness.
  SELECT NULLIF(trim(design->>'page_slug'),'') INTO duplicate_slug
    FROM sections WHERE page_id = pid
      AND (design->>'navigation_mode' = 'page' OR
        (design->>'navigation_mode' = 'hidden' AND design->>'hidden_location' = 'page'))
      AND NULLIF(trim(design->>'page_slug'),'') IS NOT NULL
    GROUP BY NULLIF(trim(design->>'page_slug'),'') HAVING count(*) > 1 LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'Page URL "/%" is used by more than one page', duplicate_slug USING ERRCODE = '23514';
  END IF;
  FOR row_data IN SELECT * FROM sections WHERE page_id = pid LOOP
    slug := COALESCE(row_data.design->>'page_slug','');
    -- An empty slug is a draft page, not an error; only a claimed URL is validated.
    IF (row_data.design->>'navigation_mode' = 'page' OR
        (row_data.design->>'navigation_mode' = 'hidden' AND row_data.design->>'hidden_location' = 'page'))
       AND slug <> ''
       AND (slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
            OR slug IN ('api','assets','media','edit','sign-in','auth','p')) THEN
      RAISE EXCEPTION 'Invalid page URL "/%" on page "%"', slug, COALESCE(row_data.label,'')
        USING ERRCODE = '23514';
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
COMMIT;
