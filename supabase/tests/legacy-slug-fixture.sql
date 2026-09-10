-- Installed before the navigation trigger, reproducing the real Bachata Sphere site:
-- route-owning sections whose slug is missing entirely or stored as an empty string.
-- The original trigger (20260910020000) rejects those shapes on write only, so rows
-- seeded before it exists survive; page-route-rules.sql proves they can be saved again.
\set ON_ERROR_STOP on
BEGIN;
INSERT INTO auth.users(id,email) VALUES
 ('66666666-6666-4666-8666-666666666666','legacy-slug@example.test');
INSERT INTO pages_v2(id,owner_id,slug) VALUES
 ('dddddddd-dddd-4ddd-8ddd-dddddddddddd','66666666-6666-4666-8666-666666666666','legacy-slug');
INSERT INTO sections(id,page_id,type,layout,label,design,content) VALUES
 ('d1d1d1d1-d1d1-4d1d-8d1d-d1d1d1d1d1d1','dddddddd-dddd-4ddd-8ddd-dddddddddddd','countdown','full-width','Countdown',
  '{"navigation_mode":"hidden","hidden_location":"page"}',
  '{"title":"Next edition"}'),
 ('d2d2d2d2-d2d2-4d2d-8d2d-d2d2d2d2d2d2','dddddddd-dddd-4ddd-8ddd-dddddddddddd','metadata','full-width','Contest',
  '{"navigation_mode":"hidden","hidden_location":"page","page_slug":""}',
  '{"advanced_seo":true,"seo_title":"Contest"}'),
 ('d3d3d3d3-d3d3-4d3d-8d3d-d3d3d3d3d3d3','dddddddd-dddd-4ddd-8ddd-dddddddddddd','metadata','full-width','Festival',
  '{"navigation_mode":"page","page_slug":"festival"}',
  '{"advanced_seo":true,"seo_title":"Festival"}'),
 ('d4d4d4d4-d4d4-4d4d-8d4d-d4d4d4d4d4d4','dddddddd-dddd-4ddd-8ddd-dddddddddddd','about','card','Contest details',
  '{"navigation_mode":"hidden","hidden_location":"parent","hidden_parent_id":"d2d2d2d2-d2d2-4d2d-8d2d-d2d2d2d2d2d2"}',
  '{"text":"Keep this content"}');
COMMIT;
