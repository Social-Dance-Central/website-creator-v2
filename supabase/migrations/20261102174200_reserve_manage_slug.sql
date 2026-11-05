-- Reserve the `manage` page route for NEW claims.
--
-- With the QR code wristbands plugin on, the exported app owns /manage (the organizer
-- scanner screen): react-router ranks the static /manage route above /:slug, so a page
-- whose URL is `manage` is prerendered at dist/manage/index.html but hydrates as the
-- scanner screen, and the page itself cannot be reached. A page may no longer CLAIM it.
--
-- Unlike the other reserved slugs this one is enforced only when a section newly claims
-- the URL (INSERT, or an UPDATE where the section did not already own a route with slug
-- `manage`): the trigger is whole-page and deferred, so rejecting a page that already
-- uses `manage` would reject every later save of it (and wedge the collab projection).
-- Existing `manage` pages keep saving; the owner renames them when they want the wristband
-- scanner. src/lib/slug.ts mirrors this as NEW_ONLY_RESERVED_SLUGS; the parity test
-- src/lib/__tests__/page-route-sql-parity.test.ts pins both lists.
--
-- Differences from the previous definition (20260911030000_navigation_trigger_perf.sql),
-- and the only ones:
--   1. a row-level check at the top of the function, before the per-page dedupe, raising
--      'Invalid page URL "/manage" on page "..."' (23514) for a newly claimed `manage`;
--   2. the DECLARE list is unchanged except for the `old_claims boolean` helper used by (1).
-- The whole-page loop below is byte-for-byte the previous one (its reserved list is unchanged).
BEGIN;

CREATE OR REPLACE FUNCTION public.validate_page_navigation() RETURNS trigger LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE pid uuid; row_data record; parent uuid; visited uuid[]; depth integer; slug text; duplicate_slug text; seen text; old_claims boolean;
BEGIN
  pid := CASE WHEN TG_OP = 'DELETE' THEN OLD.page_id ELSE NEW.page_id END;
  -- Reserved for NEW claims only (see the header): checked on the firing row itself, before the
  -- per-page dedupe below skips the later firings of the same flush.
  -- (NEW / OLD are only assigned for the operations that have them, so each is read inside its own branch.)
  IF TG_OP <> 'DELETE' THEN
    IF (NEW.design->>'navigation_mode' = 'page' OR
        (NEW.design->>'navigation_mode' = 'hidden' AND NEW.design->>'hidden_location' = 'page'))
       AND COALESCE(NEW.design->>'page_slug','') IN ('manage') THEN
      old_claims := false;
      IF TG_OP = 'UPDATE' THEN
        old_claims := (OLD.design->>'navigation_mode' = 'page' OR
                       (OLD.design->>'navigation_mode' = 'hidden' AND OLD.design->>'hidden_location' = 'page'))
                      AND COALESCE(OLD.design->>'page_slug','') IN ('manage');
      END IF;
      IF NOT COALESCE(old_claims, false) THEN
        RAISE EXCEPTION 'Invalid page URL "/%" on page "%"', NEW.design->>'page_slug', COALESCE(NEW.label,'')
          USING ERRCODE = '23514';
      END IF;
    END IF;
  END IF;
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
