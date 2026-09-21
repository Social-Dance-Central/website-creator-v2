-- Drop the dead save_full_page tombstone.
--
-- The plain save_full_page(uuid,jsonb,jsonb,jsonb,jsonb) overload has been a
-- no-op tombstone since 20260910010000_versioned_page_saves.sql:215 — its body is
-- just:
--   RAISE EXCEPTION 'Reload required: ...' USING ERRCODE = '55000';
-- It was never dropped, and its original GRANT EXECUTE ... TO authenticated
-- survived every CREATE OR REPLACE, so it remains a callable, always-erroring
-- function granted to authenticated with no app caller (the client no-ops under
-- collab; the live writer is save_full_page_service, service_role only). Its
-- versioned successor save_full_page_v2 was already cleanly dropped in
-- 20260921010000_skip_orphan_section_translations.sql; this removes the last
-- leftover. Grants die with the function, so no separate REVOKE is needed.
--
-- Pure removal of dead surface area — no behavior change for any live path.
-- Idempotent (IF EXISTS), safe to re-run. Auto-deploys on merge to main via the
-- Supabase GitHub integration (watches supabase/migrations/); no manual apply.
BEGIN;

DROP FUNCTION IF EXISTS public.save_full_page(uuid, jsonb, jsonb, jsonb, jsonb);

COMMIT;
