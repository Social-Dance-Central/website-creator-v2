-- Enforce the same optional navigation modes as the editor schema. Existing
-- rows remain readable for repair; updated rows must satisfy the constraints.
BEGIN;
ALTER TABLE public.sections ADD CONSTRAINT sections_navigation_mode_check
  CHECK (design->>'navigation_mode' IS NULL OR design->>'navigation_mode' IN ('menu','submenu','page','hidden')) NOT VALID;
ALTER TABLE public.sections ADD CONSTRAINT sections_hidden_location_check
  CHECK (design->>'hidden_location' IS NULL OR design->>'hidden_location' IN ('main','page','parent')) NOT VALID;
COMMIT;
