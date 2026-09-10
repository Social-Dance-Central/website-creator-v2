-- Performance: collapse the per-row page-navigation validation and parent-revision
-- bump to once per page per constraint-check.
--
-- Both triggers fire FOR EACH ROW on `sections` (and, for the revision bump, on the
-- other child tables). A `save_full_page_v2` call that touches N sections therefore
-- ran the O(N) navigation validation N times (O(N^2)) and issued N redundant
-- `UPDATE pages_v2` writes (each re-firing `bump_page_version`). On large pages this
-- pinned Postgres CPU and, because the deferred validation held the page's
-- `FOR UPDATE` lock for the whole O(N^2) pass, widened the window for `40001`
-- optimistic-lock conflicts.
--
-- Dedupe uses transaction-local markers (custom GUCs, `is_local => true`, reset at
-- COMMIT). The navigation validation trigger is DEFERRABLE INITIALLY DEFERRED, so its
-- N firings all run consecutively at the commit flush: the first firing validates the
-- page's final state, the rest short-circuit. A companion BEFORE STATEMENT trigger
-- clears the validation marker at every statement boundary so that incremental
-- validation under `SET CONSTRAINTS ... IMMEDIATE` (and any later same-transaction
-- statement) still re-validates — only the consecutive firings of a single flush are
-- collapsed. Validation logic and messages are otherwise the current definitions
-- unchanged.
BEGIN;

-- Reset the per-flush validation marker at each statement boundary. Without this the
-- marker would persist across a transaction and wrongly skip re-validation of a later
-- statement (e.g. after SET CONSTRAINTS ALL IMMEDIATE). Deferred row-level firings run
-- at commit with no statement executing between them, so they still share one marker.
CREATE FUNCTION public.reset_nav_validation_marker() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM set_config('app.nav_validated_pages', ',', true);
  RETURN NULL;
END $$;
CREATE TRIGGER reset_nav_validation_marker BEFORE INSERT OR UPDATE OR DELETE ON public.sections
FOR EACH STATEMENT EXECUTE FUNCTION public.reset_nav_validation_marker();

-- Validate each page's routing once per constraint-check flush (was O(N^2) per save).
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

-- Bump each parent page's revision at most once per transaction (was one UPDATE, and
-- one version bump, per child row). now() is constant within a transaction, so the
-- single bump carries the correct timestamp. Unlike validation, this dedupe is
-- transaction-wide by design: the parent's updated_at/version only needs one bump per
-- page per transaction regardless of how many child rows changed.
CREATE OR REPLACE FUNCTION public.touch_parent_page_revision() RETURNS trigger LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE old_page uuid; new_page uuid; seen text; to_touch uuid[] := '{}';
BEGIN
  IF TG_TABLE_NAME = 'section_translations' THEN
    IF TG_OP <> 'INSERT' THEN SELECT page_id INTO old_page FROM sections WHERE id = OLD.section_id; END IF;
    IF TG_OP <> 'DELETE' THEN SELECT page_id INTO new_page FROM sections WHERE id = NEW.section_id; END IF;
  ELSE
    IF TG_OP <> 'INSERT' THEN old_page := OLD.page_id; END IF;
    IF TG_OP <> 'DELETE' THEN new_page := NEW.page_id; END IF;
  END IF;
  seen := COALESCE(current_setting('app.touched_pages', true), ',');
  IF old_page IS NOT NULL AND position(',' || old_page::text || ',' in seen) = 0 THEN
    to_touch := array_append(to_touch, old_page); seen := seen || old_page::text || ',';
  END IF;
  IF new_page IS NOT NULL AND position(',' || new_page::text || ',' in seen) = 0 THEN
    to_touch := array_append(to_touch, new_page); seen := seen || new_page::text || ',';
  END IF;
  IF array_length(to_touch, 1) IS NOT NULL THEN
    PERFORM set_config('app.touched_pages', seen, true);
    UPDATE pages_v2 SET updated_at = now() WHERE id = ANY(to_touch);
  END IF;
  RETURN NULL;
END $$;

COMMIT;
