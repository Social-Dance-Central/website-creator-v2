-- Prove the original migration blocks an unrelated edit to this legacy site.
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','55555555-5555-4555-8555-555555555555',true);
DO $$ DECLARE revision bigint; BEGIN
  SELECT version INTO revision FROM pages_v2 WHERE id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
  BEGIN
    PERFORM save_full_page_v2('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','{}','{}',
      '[{"id":"abababab-abab-4bab-8bab-abababababab","type":"about","layout":"card","label":"Changed"}]',
      '{}',revision,'{}');
    SET CONSTRAINTS ALL IMMEDIATE;
    RAISE EXCEPTION 'Expected legacy blog route to block saving before repair';
  EXCEPTION WHEN check_violation THEN
    IF SQLERRM <> 'Invalid or reserved page route slug' THEN RAISE; END IF;
  END;
END $$;
ROLLBACK;
