\set ON_ERROR_STOP on
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','55555555-5555-4555-8555-555555555555',true);
DO $$ DECLARE revision bigint; saved_revision bigint; payload jsonb; route_slug text; BEGIN
  SELECT version INTO revision FROM pages_v2 WHERE id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
  -- The editor sends every section, including the unchanged Blog page.
  SELECT jsonb_agg(jsonb_build_object('id',id,'type',type,'layout',layout,'label',
    CASE WHEN type='about' THEN 'Changed' ELSE label END,'design',design,'content',content))
    INTO payload FROM sections WHERE page_id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
  -- Vehicle for the navigation trigger / version-bump: the actual normalized
  -- write now goes through the service-role projection writer.
  SET LOCAL ROLE service_role;
  SELECT save_full_page_service('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','{}','{}',payload,'{}','{}')
    INTO saved_revision;
  SET LOCAL ROLE authenticated;
  SET CONSTRAINTS ALL IMMEDIATE;
  IF saved_revision <= revision THEN RAISE EXCEPTION 'Revision did not advance'; END IF;
  IF NOT EXISTS (SELECT 1 FROM sections WHERE id='ffffffff-ffff-4fff-8fff-ffffffffffff'
      AND design->>'page_slug'='blog' AND content->>'seo_title'='Clínica Blog') THEN
    RAISE EXCEPTION 'Legacy Blog page or SEO lost';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM sections WHERE id='abababab-abab-4bab-8bab-abababababab'
      AND label='Changed' AND content->>'text'='Keep this content'
      AND design->>'hidden_parent_id'='ffffffff-ffff-4fff-8fff-ffffffffffff') THEN
    RAISE EXCEPTION 'Unrelated edit did not persist or attached content was lost';
  END IF;
  IF jsonb_array_length(get_full_page('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee')->'sections') <> 2 THEN
    RAISE EXCEPTION 'Blog page did not survive reload';
  END IF;
  -- blog is allowed, but duplicate routes and all other reserved slugs remain forbidden.
  FOREACH route_slug IN ARRAY ARRAY['blog','edit','sign-in','p','api','assets','media','auth','bad_slug'] LOOP
    BEGIN
      INSERT INTO sections(page_id,type,layout,design) VALUES
        ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','metadata','full-width',
         jsonb_build_object('navigation_mode','page','page_slug',route_slug));
      RAISE EXCEPTION 'Invalid/duplicate route accepted: %', route_slug;
    EXCEPTION WHEN check_violation THEN NULL;
    END;
  END LOOP;
  -- A hidden-in-menu Blog remains a valid standalone page and does not block saving.
  UPDATE sections SET design=design || '{"navigation_mode":"hidden","hidden_location":"page"}'::jsonb
    WHERE id='ffffffff-ffff-4fff-8fff-ffffffffffff';
END $$;
ROLLBACK;
