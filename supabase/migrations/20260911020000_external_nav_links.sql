-- Allow an "external" navigation mode for page nodes: a metadata section that
-- renders an external URL link in the navbar (its destination + open-in-new-tab
-- live in the section `content`, so no new column is needed). Widen the existing
-- navigation_mode CHECK to accept it; every other constraint/trigger already
-- ignores non-page/hidden modes, so external nodes need no slug and generate no
-- route. Existing rows remain readable for repair; updated rows must satisfy it.
BEGIN;
ALTER TABLE public.sections DROP CONSTRAINT IF EXISTS sections_navigation_mode_check;
ALTER TABLE public.sections ADD CONSTRAINT sections_navigation_mode_check
  CHECK (design->>'navigation_mode' IS NULL OR design->>'navigation_mode' IN ('menu','submenu','page','hidden','external')) NOT VALID;
COMMIT;
