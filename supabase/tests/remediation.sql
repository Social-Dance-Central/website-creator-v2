\set ON_ERROR_STOP on
BEGIN;
INSERT INTO auth.users(id,email) VALUES
 ('11111111-1111-4111-8111-111111111111','owner-remediation@example.test'),
 ('22222222-2222-4222-8222-222222222222','viewer-remediation@example.test'),
 ('33333333-3333-4333-8333-333333333333','editor-remediation@example.test'),
 ('44444444-4444-4444-8444-444444444444','outsider-remediation@example.test');
INSERT INTO pages_v2(id,owner_id,slug) VALUES
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','remediation-check'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','44444444-4444-4444-8444-444444444444','remediation-check');
INSERT INTO page_collaborators(page_id,user_id,role,accepted_at) VALUES
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','22222222-2222-4222-8222-222222222222','viewer',now()),
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','33333333-3333-4333-8333-333333333333','editor',now());
INSERT INTO sections(id,page_id,type,layout,content) VALUES
 ('cccccccc-cccc-4ccc-8ccc-cccccccccccc','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','enhanced_gallery','full-width','{"enhancedGalleryImages":[]}'),
 ('dddddddd-dddd-4ddd-8ddd-dddddddddddd','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','about','card','{}');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
DO $$ DECLARE n integer; BEGIN
  SELECT count(*) INTO n FROM sections WHERE page_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  IF n <> 1 THEN RAISE EXCEPTION 'Viewer cannot read'; END IF;
  UPDATE sections SET label='illegal' WHERE id='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'Viewer wrote section'; END IF;
  BEGIN
    INSERT INTO sections(page_id,type,layout) VALUES('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','about','card');
    RAISE EXCEPTION 'Viewer inserted section';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true);
DO $$ DECLARE revision bigint; next_revision bigint; n integer; BEGIN
  SELECT version INTO revision FROM pages_v2 WHERE id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  -- The normalized write now goes through the service-role projection writer.
  SET LOCAL ROLE service_role;
  SELECT save_full_page_service('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','{}','{}','[]','{}','{}') INTO next_revision;
  SET LOCAL ROLE authenticated;
  IF next_revision <= revision THEN RAISE EXCEPTION 'Version did not advance'; END IF;
  SELECT count(*) INTO n FROM sections WHERE page_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  IF n <> 1 THEN RAISE EXCEPTION 'Absent section was deleted'; END IF;
  -- Last-projection-wins: save_full_page_service takes no expected_version, so a
  -- second store never raises 40001. An identical payload is a digest no-op that
  -- returns the already-advanced version (still greater than the original revision).
  SET LOCAL ROLE service_role;
  SELECT save_full_page_service('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','{}','{}','[]','{}','{}') INTO next_revision;
  SET LOCAL ROLE authenticated;
  IF next_revision <= revision THEN RAISE EXCEPTION 'Stale (last-writer-wins) save did not advance version'; END IF;
  BEGIN
    SET LOCAL ROLE service_role;
    PERFORM save_full_page_service('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','{}','{}',
      '[{"id":"dddddddd-dddd-4ddd-8ddd-dddddddddddd","type":"about","layout":"card"}]','{}','{}');
    RAISE EXCEPTION 'Cross-page upsert accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  -- Save/reload a real 1,000-image gallery through Postgres and the read RPC.
  SET LOCAL ROLE service_role;
  SELECT save_full_page_service('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','{}','{}',
    jsonb_build_array(jsonb_build_object('id','cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      'type','enhanced_gallery','layout','full-width','content',jsonb_build_object('enhancedGalleryImages',
        (SELECT jsonb_agg(jsonb_build_object('url','https://example.test/'||i||'.jpg','caption',i::text) ORDER BY i)
         FROM generate_series(1,1000) i)))),'{}','{}') INTO next_revision;
  SET LOCAL ROLE authenticated;
  IF jsonb_array_length(get_full_page('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')->'sections'->0->'section'->'content'->'enhancedGalleryImages') <> 1000 THEN
    RAISE EXCEPTION 'Gallery count changed on reload';
  END IF;
  SET LOCAL ROLE service_role;
  PERFORM save_full_page_service('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','{}','{}','[]','{}',
    '{"sections":["cccccccc-cccc-4ccc-8ccc-cccccccccccc"]}');
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO n FROM sections WHERE page_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  IF n <> 0 THEN RAISE EXCEPTION 'Explicit final-section deletion failed'; END IF;
END $$;
-- Deferred validation must actually run before the test transaction rolls back.
SET CONSTRAINTS ALL IMMEDIATE;
DO $$ BEGIN
  BEGIN
    INSERT INTO sections(page_id,type,layout,design) VALUES
      ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','about','full-width','{"navigation_mode":"page","page_slug":"edit"}');
    RAISE EXCEPTION 'Reserved route accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    INSERT INTO sections(page_id,type,layout,design) VALUES
      ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','about','full-width','{"parent_section_id":"dddddddd-dddd-4ddd-8ddd-dddddddddddd"}');
    RAISE EXCEPTION 'Foreign parent accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
RESET ROLE;
DO $$ BEGIN
  BEGIN
    UPDATE sections SET page_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' WHERE id='dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    RAISE EXCEPTION 'Section page identity changed';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    UPDATE sections SET design='{"navigation_mode":"invalid"}' WHERE id='dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    RAISE EXCEPTION 'Invalid navigation mode accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
ROLLBACK;
