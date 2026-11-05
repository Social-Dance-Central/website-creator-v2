-- Page routes: a missing/empty slug is a draft page and must never block a save;
-- a slug that is present must be well formed, unreserved and unique, and every
-- rejection must name the offending slug and the page it belongs to.
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','66666666-6666-4666-8666-666666666666',true);
DO $$
DECLARE
  revision bigint; saved_revision bigint; payload jsonb;
  bad_slug text; parent_id uuid; child_id uuid; level integer;
BEGIN
  SELECT version INTO revision FROM pages_v2 WHERE id='dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  -- The editor sends every section back, including the two slug-less draft pages.
  SELECT jsonb_agg(jsonb_build_object('id',id,'type',type,'layout',layout,'label',label,
    'design',design,'content',content))
    INTO payload FROM sections WHERE page_id='dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  -- Vehicle for the navigation trigger / version-bump: write via the service-role projection.
  SET LOCAL ROLE service_role;
  SELECT save_full_page_service('dddddddd-dddd-4ddd-8ddd-dddddddddddd','{}','{}',payload,'{}','{}')
    INTO saved_revision;
  SET LOCAL ROLE authenticated;
  SET CONSTRAINTS ALL IMMEDIATE;
  IF saved_revision <= revision THEN RAISE EXCEPTION 'Revision did not advance'; END IF;
  IF jsonb_array_length(get_full_page('dddddddd-dddd-4ddd-8ddd-dddddddddddd')->'sections') <> 4 THEN
    RAISE EXCEPTION 'Draft pages did not survive reload';
  END IF;
  -- Slugs are stored, never repaired: '' stays '' and a missing key stays missing.
  IF NOT EXISTS (SELECT 1 FROM sections WHERE id='d2d2d2d2-d2d2-4d2d-8d2d-d2d2d2d2d2d2'
      AND design->>'page_slug'='' AND label='Contest') THEN
    RAISE EXCEPTION 'Empty page slug was rewritten';
  END IF;
  IF EXISTS (SELECT 1 FROM sections WHERE id='d1d1d1d1-d1d1-4d1d-8d1d-d1d1d1d1d1d1'
      AND design ? 'page_slug') THEN
    RAISE EXCEPTION 'Missing page slug was invented';
  END IF;

  -- Malformed and reserved slugs are rejected, and the message names both the slug
  -- and the page so the editor can point at the offending row.
  FOREACH bad_slug IN ARRAY ARRAY['Próximos_Eventos','contacto--','-x','a--b','Upper',
                                  'api','assets','media','edit','sign-in','auth','p','manage'] LOOP
    BEGIN
      INSERT INTO sections(page_id,type,layout,label,design) VALUES
        ('dddddddd-dddd-4ddd-8ddd-dddddddddddd','metadata','full-width','Bad page',
         jsonb_build_object('navigation_mode','page','page_slug',bad_slug));
      RAISE EXCEPTION 'Invalid route accepted: %', bad_slug;
    EXCEPTION WHEN check_violation THEN
      IF position(bad_slug in SQLERRM) = 0 OR position('Bad page' in SQLERRM) = 0 THEN
        RAISE EXCEPTION 'unexpected message: %', SQLERRM;
      END IF;
    END;
  END LOOP;

  -- blog is a normal route again; only the app/server routes are reserved.
  INSERT INTO sections(id,page_id,type,layout,label,design) VALUES
    ('d5d5d5d5-d5d5-4d5d-8d5d-d5d5d5d5d5d5','dddddddd-dddd-4ddd-8ddd-dddddddddddd',
     'metadata','full-width','Blog','{"navigation_mode":"page","page_slug":"blog"}');
  DELETE FROM sections WHERE id='d5d5d5d5-d5d5-4d5d-8d5d-d5d5d5d5d5d5';

  -- A second page claiming an existing URL is rejected by name.
  BEGIN
    INSERT INTO sections(page_id,type,layout,label,design) VALUES
      ('dddddddd-dddd-4ddd-8ddd-dddddddddddd','metadata','full-width','Festival copy',
       '{"navigation_mode":"page","page_slug":"festival"}');
    RAISE EXCEPTION 'Duplicate route accepted';
  EXCEPTION WHEN check_violation THEN
    IF position('"/festival"' in SQLERRM) = 0 THEN
      RAISE EXCEPTION 'unexpected message: %', SQLERRM;
    END IF;
  END;

  -- Empty slugs never collide with each other, however many draft pages exist.
  INSERT INTO sections(page_id,type,layout,label,design) VALUES
    ('dddddddd-dddd-4ddd-8ddd-dddddddddddd','about','card','Draft one',
     '{"navigation_mode":"hidden","hidden_location":"page","page_slug":""}'),
    ('dddddddd-dddd-4ddd-8ddd-dddddddddddd','about','card','Draft two',
     '{"navigation_mode":"page"}');

  -- Five nesting levels are allowed; the sixth is not.
  parent_id := NULL;
  FOR level IN 1..5 LOOP
    child_id := gen_random_uuid();
    INSERT INTO sections(id,page_id,type,layout,label,design) VALUES
      (child_id,'dddddddd-dddd-4ddd-8ddd-dddddddddddd','metadata','full-width','Level '||level,
       jsonb_strip_nulls(jsonb_build_object('navigation_mode','page','page_slug','level-'||level,
         'parent_section_id',parent_id)));
    parent_id := child_id;
  END LOOP;
  BEGIN
    INSERT INTO sections(page_id,type,layout,label,design) VALUES
      ('dddddddd-dddd-4ddd-8ddd-dddddddddddd','metadata','full-width','Level 6',
       jsonb_build_object('navigation_mode','page','page_slug','level-6','parent_section_id',parent_id));
    RAISE EXCEPTION 'Sixth nesting level accepted';
  EXCEPTION WHEN check_violation THEN
    IF position('exceeds five levels' in SQLERRM) = 0 THEN
      RAISE EXCEPTION 'unexpected message: %', SQLERRM;
    END IF;
  END;
END $$;
ROLLBACK;

-- Deferred-flush dedupe (perf): a single save_full_page_service call that upserts many
-- sections fires the deferred navigation validation once per row. The dedupe collapses
-- those consecutive firings to one full-page check — it must still catch a duplicate
-- route introduced within that one save, not skip it.
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','66666666-6666-4666-8666-666666666666',true);
DO $$
DECLARE revision bigint; payload jsonb; existing jsonb;
BEGIN
  SELECT version INTO revision FROM pages_v2 WHERE id='dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  -- Keep the page's real sections and add two new ones claiming the SAME url in one save.
  SELECT jsonb_agg(jsonb_build_object('id',id,'type',type,'layout',layout,'label',label,
    'design',design,'content',content))
    INTO existing FROM sections WHERE page_id='dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  payload := existing
    || jsonb_build_object('id',gen_random_uuid(),'type','metadata','layout','full-width',
         'label','Dup A','design','{"navigation_mode":"page","page_slug":"dup"}'::jsonb,'content','{}'::jsonb)
    || jsonb_build_object('id',gen_random_uuid(),'type','metadata','layout','full-width',
         'label','Dup B','design','{"navigation_mode":"page","page_slug":"dup"}'::jsonb,'content','{}'::jsonb);
  BEGIN
    -- Vehicle for the navigation trigger; write via the service-role projection.
    SET LOCAL ROLE service_role;
    PERFORM save_full_page_service('dddddddd-dddd-4ddd-8ddd-dddddddddddd','{}','{}',payload,'{}','{}');
    SET CONSTRAINTS ALL IMMEDIATE; -- force the deferred validation to run now
    RAISE EXCEPTION 'Duplicate route within one save accepted';
  EXCEPTION WHEN check_violation THEN
    IF position('"/dup"' in SQLERRM) = 0 THEN
      RAISE EXCEPTION 'unexpected message: %', SQLERRM;
    END IF;
  END;
END $$;
ROLLBACK;

-- `manage` is reserved for NEW claims only (20261102174200): choosing it is rejected, but a
-- page that already has it keeps saving (the whole-page deferred trigger must not wedge it).
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','66666666-6666-4666-8666-666666666666',true);
DO $$
BEGIN
  SET CONSTRAINTS ALL IMMEDIATE;
  -- Renaming an existing page to `manage` is rejected, naming the slug and the page.
  BEGIN
    UPDATE sections SET design = jsonb_set(design,'{page_slug}','"manage"')
      WHERE id='d3d3d3d3-d3d3-4d3d-8d3d-d3d3d3d3d3d3';
    RAISE EXCEPTION 'Rename to manage accepted';
  EXCEPTION WHEN check_violation THEN
    IF position('"/manage"' in SQLERRM) = 0 OR position('Festival' in SQLERRM) = 0 THEN
      RAISE EXCEPTION 'unexpected message: %', SQLERRM;
    END IF;
  END;
  -- Turning an existing scroll section into a `manage` page is a new claim too.
  BEGIN
    UPDATE sections SET design = '{"navigation_mode":"page","page_slug":"manage"}'
      WHERE id='d4d4d4d4-d4d4-4d4d-8d4d-d4d4d4d4d4d4';
    RAISE EXCEPTION 'Scroll to manage page accepted';
  EXCEPTION WHEN check_violation THEN
    IF position('"/manage"' in SQLERRM) = 0 THEN
      RAISE EXCEPTION 'unexpected message: %', SQLERRM;
    END IF;
  END;
END $$;
ROLLBACK;

BEGIN;
-- Seed a page that ALREADY uses `manage` as the superuser, with triggers off (as if it
-- predated the rule), then prove every later save still works.
SET LOCAL session_replication_role = replica;
INSERT INTO sections(id,page_id,type,layout,label,design,content) VALUES
  ('d6d6d6d6-d6d6-4d6d-8d6d-d6d6d6d6d6d6','dddddddd-dddd-4ddd-8ddd-dddddddddddd','metadata','full-width','Old manage page',
   '{"navigation_mode":"page","page_slug":"manage"}','{}');
SET LOCAL session_replication_role = origin;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','66666666-6666-4666-8666-666666666666',true);
DO $$
DECLARE payload jsonb; saved bigint;
BEGIN
  -- The editor sends every section back; change the existing manage page's label and another page's label.
  SELECT jsonb_agg(jsonb_build_object('id',id,'type',type,'layout',layout,
      'label', CASE WHEN id='d6d6d6d6-d6d6-4d6d-8d6d-d6d6d6d6d6d6' THEN 'Renamed label' ELSE label END,
      'design',design,'content',content))
    INTO payload FROM sections WHERE page_id='dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  SET LOCAL ROLE service_role;
  SELECT save_full_page_service('dddddddd-dddd-4ddd-8ddd-dddddddddddd','{}','{}',payload,'{}','{}') INTO saved;
  SET LOCAL ROLE authenticated;
  SET CONSTRAINTS ALL IMMEDIATE;
  IF NOT EXISTS (SELECT 1 FROM sections WHERE id='d6d6d6d6-d6d6-4d6d-8d6d-d6d6d6d6d6d6'
      AND label='Renamed label' AND design->>'page_slug'='manage') THEN
    RAISE EXCEPTION 'The existing manage page was not saved';
  END IF;
  -- Plain UPDATEs of other columns keep working too.
  UPDATE sections SET content = '{"title":"still saves"}' WHERE id='d6d6d6d6-d6d6-4d6d-8d6d-d6d6d6d6d6d6';
  -- A second page cannot claim it, and moving away from it and back is a fresh claim.
  BEGIN
    INSERT INTO sections(page_id,type,layout,label,design) VALUES
      ('dddddddd-dddd-4ddd-8ddd-dddddddddddd','metadata','full-width','Second manage',
       '{"navigation_mode":"page","page_slug":"manage"}');
    RAISE EXCEPTION 'Second claim accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  UPDATE sections SET design = '{"navigation_mode":"page","page_slug":"moved"}'
    WHERE id='d6d6d6d6-d6d6-4d6d-8d6d-d6d6d6d6d6d6';
  BEGIN
    UPDATE sections SET design = '{"navigation_mode":"page","page_slug":"manage"}'
      WHERE id='d6d6d6d6-d6d6-4d6d-8d6d-d6d6d6d6d6d6';
    RAISE EXCEPTION 'Moving back to manage accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
END $$;
ROLLBACK;
