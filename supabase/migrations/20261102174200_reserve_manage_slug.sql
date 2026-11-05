-- Reserve the `manage` page route.
--
-- With the QR code wristbands plugin on, the exported app owns /manage (the organizer
-- scanner screen): react-router ranks the static /manage route above /:slug, so a page
-- whose URL is `manage` was prerendered at dist/manage/index.html but hydrated as the
-- scanner screen, and the page itself could not be reached. `manage` joins the other
-- single-segment routes the app owns (src/lib/slug.ts RESERVED_SLUGS, kept verbatim in
-- step by src/lib/__tests__/page-route-sql-parity.test.ts).
--
-- The function body is the current definition (20260911030000_navigation_trigger_perf.sql)
-- with ONE change: 'manage' in the reserved list. CREATE OR REPLACE keeps the grants and
-- the trigger bindings. A page that already claims /manage is not rewritten; its next
-- save is rejected naming the slug and the page ('Invalid page URL "/manage" on page
-- "..."'), like every other reserved slug, so the owner renames it.
BEGIN;

CREATE OR REPLACE FUNCTION public.validate_page_navigation() RETURNS trigger LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE pid uuid; row_data record; parent uuid; visited uuid[]; depth integer; slug text; duplicate_slug text; seen text;
BEGIN
  pid := CASE WHEN TG_OP = 'DELETE' THEN OLD.page_id ELSE NEW.page_id END;
  -- Dedupe within one constraint-check flush: this FOR EACH ROW trigger fires once per
  -- changed section, but the whole-page check only needs to run once over the final
  -- state. The marker is reset per statement by reset_nav_validation_marker(), so this
  -- only collapses the consecutive firings of a single (deferred) flush.
  seen := COALESCE(current_setting('app.nav_validated_pages', true), ',');
  IF position(',' || pid::text || ',' in seen) > 0 THEN RETURN NULL; END IF;
  PERFORM set_config('app.nav_validated_pages', seen || pid::text || ',', true);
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
            OR slug IN ('api','assets','media','edit','sign-in','auth','p','manage')) THEN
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
