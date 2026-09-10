-- Installed before the navigation trigger, reproducing a real pre-existing site.
\set ON_ERROR_STOP on
BEGIN;
INSERT INTO auth.users(id,email) VALUES
 ('55555555-5555-4555-8555-555555555555','legacy-blog@example.test');
INSERT INTO pages_v2(id,owner_id,slug) VALUES
 ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','55555555-5555-4555-8555-555555555555','legacy-blog');
INSERT INTO sections(id,page_id,type,layout,label,design,content) VALUES
 ('ffffffff-ffff-4fff-8fff-ffffffffffff','eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','metadata','full-width','Blog',
  '{"navigation_mode":"page","page_slug":"blog"}',
  '{"advanced_seo":true,"seo_title":"Clínica Blog","seo_description":"Original SEO"}'),
 ('abababab-abab-4bab-8bab-abababababab','eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','about','card','Original',
  '{"navigation_mode":"hidden","hidden_location":"parent","hidden_parent_id":"ffffffff-ffff-4fff-8fff-ffffffffffff"}',
  '{"text":"Keep this content"}');
COMMIT;
