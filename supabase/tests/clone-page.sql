-- clone_page hardening + regression guards (deep-audit round 8, T1/L2 + id-remap).
--
-- clone_page (SECURITY DEFINER admin RPC, 20260918000000; hardened by
-- 20260923000000) had ZERO automated coverage despite two prior column-drift
-- regressions (42703 password_hash, silently-dropped translation labels). This
-- test locks in:
--   (a) the is_admin() 42501 gate,
--   (b) that every intra-page section-id cross-reference is remapped to the
--       CLONE's fresh section ids (never the source ids, never null),
--   (c) a "no column silently dropped" guard: for every column the SOURCE
--       populated, the corresponding clone row is non-null — so the next
--       forgotten column in clone_page's INSERT fails loudly here, and
--   (d) status is forced to 'draft' even when the source is 'published'
--       (a clone is a brand-new, never-exported page).
--
-- Self-contained (own BEGIN/ROLLBACK + inline RAISE assertions), matching
-- remediation.sql's conventions: fixtures are seeded as the bootstrap superuser
-- before any SET LOCAL ROLE, RPC calls run under `SET LOCAL ROLE authenticated`
-- with request.jwt.claim.sub driving auth.uid(), and deferred navigation
-- constraints are forced IMMEDIATE before the assertions read the clone.
\set ON_ERROR_STOP on
BEGIN;

-- Column-drift guard: for a matched (source, clone) row pair, every column the
-- source populated must be non-null in the clone. Enumerates the LIVE columns
-- from information_schema so a newly-added column that clone_page's INSERT
-- forgets is caught automatically. p_excluded lists columns clone_page
-- deliberately resets/regenerates (so a non-null source → null clone is fine).
CREATE FUNCTION pg_temp.assert_columns_preserved(
  p_table text, p_src jsonb, p_clone jsonb, p_excluded text[]
) RETURNS void LANGUAGE plpgsql AS $$
DECLARE col text;
BEGIN
  FOR col IN
    SELECT column_name FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = p_table
     ORDER BY ordinal_position
  LOOP
    IF col = ANY(p_excluded) THEN CONTINUE; END IF;
    IF (p_src->>col) IS NOT NULL AND (p_clone->>col) IS NULL THEN
      RAISE EXCEPTION 'clone_page dropped %.%: source populated it but the clone row is NULL (add the column to clone_page''s INSERT)', p_table, col;
    END IF;
  END LOOP;
END;
$$;

-- Fixtures (seeded as the bootstrap superuser, before any role switch).
INSERT INTO auth.users(id, email) VALUES
  ('50000000-0000-4000-8000-000000000001', 'clone-owner@example.test'),
  ('50000000-0000-4000-8000-000000000002', 'clone-admin@example.test'),
  ('50000000-0000-4000-8000-000000000003', 'clone-nonadmin@example.test');
INSERT INTO public.user_roles(user_id, role) VALUES
  ('50000000-0000-4000-8000-000000000002', 'admin');

-- Source page: PUBLISHED, with published_at + github_repo_name set (so (d) and
-- the pages_v2 reset columns are exercised). hero_content references section A.
INSERT INTO public.pages_v2(
  id, owner_id, slug, status, default_locale, hero_layout, hero_content,
  nav_mode, nav_links, social_links, custom_css, custom_head_html,
  published_at, github_repo_name, version, last_save_digest, last_write_priority
) VALUES (
  '60000000-0000-4000-8000-000000000001',
  '50000000-0000-4000-8000-000000000001',
  'clone-source', 'published', 'en', 'centered',
  '{"title":"Home","buttonTarget":"70000000-0000-4000-8000-00000000000a"}',
  'menu', '[]', '[]', 'body{color:red}', '<meta name="x">',
  now(), 'source-repo', 7, 'src-digest', 3
);

INSERT INTO public.page_settings(
  page_id, meta_title, meta_description, og_image_url, favicon_url,
  google_analytics_id, custom_domain, settings
) VALUES (
  '60000000-0000-4000-8000-000000000001',
  'Src Meta Title', 'Src Meta Desc', 'https://ex.test/og.png',
  'https://ex.test/fav.ico', 'G-SRC123', 'src.example.test',
  -- App mode + a plugin switch (copied) and the festival app backend + published
  -- app address (stripped, SEC-PUB-14 / SEC-APP-2: a clone must be connected to its
  -- own backend and its own published app).
  '{"marker":"src","app_mode":true,"app_teams":true,"app_wristband_url":"https://src.example.test/w",'
  '"app_backend_url":"https://src-festival.supabase.co","app_backend_anon_key":"src-anon-key",'
  '"app_push_public_key":"src-push-key","app_published_url":"https://src-app.example.test","app_manage_url":"https://src-staff.example.test",'
  '"app_tickets":true,"ticket_db_url":"libsql://sdc-tickets-src-org.turso.io",'
  '"ticket_stripe_mode":"connect","ticket_stripe_publishable_key":"pk_live_src","ticket_stripe_account":"acct_1Src","ticket_fee_percent":2,"ticket_fee_fixed":30}'
);

-- Two sections that cross-reference each other by section id:
--   A.design.parent_section_id -> B   (a real navigation parent, same page)
--   B.content.buttonTarget      -> A   (a scroll-to-section CTA target)
--   B.content.cta.scrollTargetId-> A   (nested id reference)
-- A is B's child only (no parent cycle: B has no parent).
INSERT INTO public.sections(
  id, page_id, type, layout, sort_order, visible, bg_type, bg_value,
  content, design, label, description
) VALUES
  ('70000000-0000-4000-8000-00000000000a',
   '60000000-0000-4000-8000-000000000001', 'about', 'card', 0, true, 'default', 'srcbg',
   '{}',
   '{"parent_section_id":"70000000-0000-4000-8000-00000000000b"}',
   'sec-a', 'sec-a-desc'),
  ('70000000-0000-4000-8000-00000000000b',
   '60000000-0000-4000-8000-000000000001', 'about', 'card', 1, true, 'default', NULL,
   '{"buttonTarget":"70000000-0000-4000-8000-00000000000a","cta":{"scrollTargetId":"70000000-0000-4000-8000-00000000000a"}}',
   '{}',
   'sec-b', 'sec-b-desc');

-- section_translations with label + description (the columns dropped by the
-- pre-20260922000000 definition) and an id cross-reference inside content.
INSERT INTO public.section_translations(section_id, locale, content, label, description) VALUES
  ('70000000-0000-4000-8000-00000000000a', 'es',
   '{"buttonTarget":"70000000-0000-4000-8000-00000000000b"}', 'sec-a-es', 'desc-a-es'),
  ('70000000-0000-4000-8000-00000000000b', 'es',
   '{}', 'sec-b-es', 'desc-b-es');

INSERT INTO public.page_translations(page_id, locale, hero_content, meta_title, meta_description) VALUES
  ('60000000-0000-4000-8000-000000000001', 'es',
   '{"title":"Inicio","buttonTarget":"70000000-0000-4000-8000-00000000000a"}',
   'Titulo es', 'Descripcion es');

INSERT INTO public.blog_posts(
  page_id, slug, title, content, excerpt, featured_image, featured_image_alt,
  author, seo_title, seo_description, focus_keyword, published, published_at, tags,
  cta_enabled, cta_text, cta_url
) VALUES (
  '60000000-0000-4000-8000-000000000001', 'post-1', 'Post Title', 'Body', 'Excerpt',
  'https://ex.test/feat.png', 'feat alt', 'Author', 'SEO Title', 'SEO Desc',
  'keyword', true, now(), ARRAY['tag-a','tag-b'],
  true, 'Quiero saber más', '/contacto/'
);

-- (a) NON-ADMIN caller -> 42501 (insufficient_privilege).
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '50000000-0000-4000-8000-000000000003', true);
DO $$ BEGIN
  BEGIN
    PERFORM public.clone_page('60000000-0000-4000-8000-000000000001');
    RAISE EXCEPTION 'non-admin was allowed to clone_page';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;

-- ADMIN caller clones the source. Stash the returned new page id in a txn-local
-- GUC so the post-RESET assertions can read it.
SELECT set_config('request.jwt.claim.sub', '50000000-0000-4000-8000-000000000002', true);
SELECT set_config('sdc_test.clone_id',
  public.clone_page('60000000-0000-4000-8000-000000000001')::text, true);
RESET ROLE;

-- Force the DEFERRABLE INITIALLY DEFERRED page_navigation_valid trigger to run
-- now (the test ROLLBACKs, so it would otherwise never validate the clone).
SET CONSTRAINTS ALL IMMEDIATE;

DO $$
DECLARE
  v_new      uuid := current_setting('sdc_test.clone_id')::uuid;
  v_src      constant uuid := '60000000-0000-4000-8000-000000000001';
  v_src_a    constant uuid := '70000000-0000-4000-8000-00000000000a';
  v_src_b    constant uuid := '70000000-0000-4000-8000-00000000000b';
  v_clone_a  uuid;
  v_clone_b  uuid;
  j_src      jsonb;
  j_clone    jsonb;
  n          integer;
BEGIN
  IF v_new IS NULL OR v_new = v_src THEN
    RAISE EXCEPTION 'clone_page returned no / same page id (%)', v_new;
  END IF;

  -- Sanity: the whole document came across.
  SELECT count(*) INTO n FROM sections WHERE page_id = v_new;
  IF n <> 2 THEN RAISE EXCEPTION 'expected 2 cloned sections, got %', n; END IF;
  SELECT count(*) INTO n FROM section_translations st
    JOIN sections s ON s.id = st.section_id WHERE s.page_id = v_new;
  IF n <> 2 THEN RAISE EXCEPTION 'expected 2 cloned section_translations, got %', n; END IF;
  SELECT count(*) INTO n FROM page_translations WHERE page_id = v_new;
  IF n <> 1 THEN RAISE EXCEPTION 'expected 1 cloned page_translation, got %', n; END IF;
  SELECT count(*) INTO n FROM blog_posts WHERE page_id = v_new;
  IF n <> 1 THEN RAISE EXCEPTION 'expected 1 cloned blog_post, got %', n; END IF;
  SELECT count(*) INTO n FROM page_settings WHERE page_id = v_new;
  IF n <> 1 THEN RAISE EXCEPTION 'expected 1 cloned page_settings, got %', n; END IF;

  -- Fresh clone section ids, matched by their (page-unique) labels.
  SELECT id INTO v_clone_a FROM sections WHERE page_id = v_new AND label = 'sec-a';
  SELECT id INTO v_clone_b FROM sections WHERE page_id = v_new AND label = 'sec-b';
  IF v_clone_a IS NULL OR v_clone_b IS NULL THEN
    RAISE EXCEPTION 'clone sections not found by label (a=%, b=%)', v_clone_a, v_clone_b;
  END IF;
  IF v_clone_a IN (v_src_a, v_src_b) OR v_clone_b IN (v_src_a, v_src_b) THEN
    RAISE EXCEPTION 'clone reused a source section id (a=%, b=%)', v_clone_a, v_clone_b;
  END IF;

  ---------------------------------------------------------------------------
  -- (d) status forced to draft; published_at + github_repo_name reset.
  ---------------------------------------------------------------------------
  SELECT to_jsonb(p.*) INTO j_clone FROM pages_v2 p WHERE id = v_new;
  IF j_clone->>'status' <> 'draft' THEN
    RAISE EXCEPTION 'clone status is % (expected draft) for a published source', j_clone->>'status';
  END IF;
  IF j_clone->>'published_at' IS NOT NULL THEN
    RAISE EXCEPTION 'clone published_at is not NULL (%)', j_clone->>'published_at';
  END IF;
  IF j_clone->>'github_repo_name' IS NOT NULL THEN
    RAISE EXCEPTION 'clone github_repo_name is not NULL (%)', j_clone->>'github_repo_name';
  END IF;

  ---------------------------------------------------------------------------
  -- (b) id-remap correctness: every intra-page reference points at a NEW
  --     section id that exists in the clone (not the source id, not null).
  ---------------------------------------------------------------------------
  -- A.design.parent_section_id -> clone B
  IF (SELECT design->>'parent_section_id' FROM sections WHERE id = v_clone_a) IS DISTINCT FROM v_clone_b::text THEN
    RAISE EXCEPTION 'clone A.parent_section_id (%) not remapped to clone B (%)',
      (SELECT design->>'parent_section_id' FROM sections WHERE id = v_clone_a), v_clone_b;
  END IF;
  -- B.content.buttonTarget -> clone A
  IF (SELECT content->>'buttonTarget' FROM sections WHERE id = v_clone_b) IS DISTINCT FROM v_clone_a::text THEN
    RAISE EXCEPTION 'clone B.buttonTarget (%) not remapped to clone A (%)',
      (SELECT content->>'buttonTarget' FROM sections WHERE id = v_clone_b), v_clone_a;
  END IF;
  -- B.content.cta.scrollTargetId -> clone A (nested)
  IF (SELECT content->'cta'->>'scrollTargetId' FROM sections WHERE id = v_clone_b) IS DISTINCT FROM v_clone_a::text THEN
    RAISE EXCEPTION 'clone B.cta.scrollTargetId (%) not remapped to clone A (%)',
      (SELECT content->'cta'->>'scrollTargetId' FROM sections WHERE id = v_clone_b), v_clone_a;
  END IF;
  -- section_translations content id-ref (A/es) -> clone B
  IF (SELECT st.content->>'buttonTarget' FROM section_translations st
        WHERE st.section_id = v_clone_a AND st.locale = 'es') IS DISTINCT FROM v_clone_b::text THEN
    RAISE EXCEPTION 'clone A/es translation buttonTarget not remapped to clone B';
  END IF;
  -- pages_v2.hero_content.buttonTarget -> clone A (and CLONED- title marker)
  IF (SELECT hero_content->>'buttonTarget' FROM pages_v2 WHERE id = v_new) IS DISTINCT FROM v_clone_a::text THEN
    RAISE EXCEPTION 'clone hero_content.buttonTarget not remapped to clone A';
  END IF;
  IF (SELECT hero_content->>'title' FROM pages_v2 WHERE id = v_new) <> 'CLONED-Home' THEN
    RAISE EXCEPTION 'clone hero title not marked CLONED-';
  END IF;
  -- page_translations.hero_content.buttonTarget -> clone A
  IF (SELECT hero_content->>'buttonTarget' FROM page_translations WHERE page_id = v_new AND locale = 'es')
       IS DISTINCT FROM v_clone_a::text THEN
    RAISE EXCEPTION 'clone page_translation hero buttonTarget not remapped to clone A';
  END IF;
  -- Assert NO source id leaked anywhere into the cloned jsonb blobs.
  IF EXISTS (
    SELECT 1 FROM sections WHERE page_id = v_new
       AND (content::text LIKE '%'||v_src_a::text||'%' OR content::text LIKE '%'||v_src_b::text||'%'
         OR design::text  LIKE '%'||v_src_a::text||'%' OR design::text  LIKE '%'||v_src_b::text||'%')
  ) OR EXISTS (
    SELECT 1 FROM pages_v2 WHERE id = v_new
       AND (hero_content::text LIKE '%'||v_src_a::text||'%' OR hero_content::text LIKE '%'||v_src_b::text||'%')
  ) THEN
    RAISE EXCEPTION 'a source section id leaked verbatim into the clone jsonb';
  END IF;

  ---------------------------------------------------------------------------
  -- (c) no-column-silently-dropped guard for every cloned table.
  ---------------------------------------------------------------------------
  -- pages_v2: id/slug/status/hero_content/timestamps/version/priority are
  -- deliberately regenerated; published_at/github_repo_name/last_save_digest
  -- are intentionally reset to NULL.
  SELECT to_jsonb(p.*) INTO j_src   FROM pages_v2 p WHERE id = v_src;
  SELECT to_jsonb(p.*) INTO j_clone FROM pages_v2 p WHERE id = v_new;
  PERFORM pg_temp.assert_columns_preserved('pages_v2', j_src, j_clone,
    ARRAY['published_at','github_repo_name','last_save_digest']);

  -- page_settings: fresh id + new page_id + fresh timestamps.
  SELECT to_jsonb(t.*) INTO j_src   FROM page_settings t WHERE page_id = v_src;
  SELECT to_jsonb(t.*) INTO j_clone FROM page_settings t WHERE page_id = v_new;
  PERFORM pg_temp.assert_columns_preserved('page_settings', j_src, j_clone,
    ARRAY['id','page_id','created_at','updated_at']);

  -- page_settings.settings: the festival app backend and the published app's
  -- address are stripped (SEC-PUB-14, SEC-APP-2);
  -- every other setting (marker, app mode, plugin switch, wristband address) is
  -- copied verbatim, and the source row keeps its backend.
  IF (j_clone->'settings') ?| ARRAY['app_backend_url','app_backend_anon_key','app_push_public_key','app_published_url','app_manage_url','ticket_db_url','ticket_stripe_mode','ticket_stripe_publishable_key','ticket_stripe_account','ticket_fee_percent','ticket_fee_fixed'] THEN
    RAISE EXCEPTION 'clone_page copied the source app backend: %', j_clone->'settings';
  END IF;
  IF (j_clone->'settings') IS DISTINCT FROM
     (j_src->'settings') - ARRAY['app_backend_url','app_backend_anon_key','app_push_public_key','app_published_url','app_manage_url','ticket_db_url','ticket_stripe_mode','ticket_stripe_publishable_key','ticket_stripe_account','ticket_fee_percent','ticket_fee_fixed'] THEN
    RAISE EXCEPTION 'clone_page changed a non-backend setting: src % clone %', j_src->'settings', j_clone->'settings';
  END IF;
  IF (j_clone->'settings'->>'marker') IS DISTINCT FROM 'src'
     OR (j_clone->'settings'->'app_mode') IS DISTINCT FROM 'true'::jsonb
     OR (j_clone->'settings'->'app_teams') IS DISTINCT FROM 'true'::jsonb
     OR (j_clone->'settings'->'app_tickets') IS DISTINCT FROM 'true'::jsonb
     OR (j_clone->'settings'->>'app_wristband_url') IS DISTINCT FROM 'https://src.example.test/w' THEN
    RAISE EXCEPTION 'clone_page dropped a preserved setting: %', j_clone->'settings';
  END IF;
  IF (j_src->'settings'->>'app_backend_url') IS DISTINCT FROM 'https://src-festival.supabase.co'
     OR (j_src->'settings'->>'app_published_url') IS DISTINCT FROM 'https://src-app.example.test' THEN
    RAISE EXCEPTION 'clone_page modified the SOURCE page settings: %', j_src->'settings';
  END IF;

  -- sections (A): remapped id + new page_id + fresh timestamps.
  SELECT to_jsonb(t.*) INTO j_src   FROM sections t WHERE id = v_src_a;
  SELECT to_jsonb(t.*) INTO j_clone FROM sections t WHERE id = v_clone_a;
  PERFORM pg_temp.assert_columns_preserved('sections', j_src, j_clone,
    ARRAY['id','page_id','created_at','updated_at']);

  -- section_translations (A/es): fresh id + remapped section_id + fresh timestamps.
  SELECT to_jsonb(t.*) INTO j_src   FROM section_translations t WHERE section_id = v_src_a AND locale = 'es';
  SELECT to_jsonb(t.*) INTO j_clone FROM section_translations t WHERE section_id = v_clone_a AND locale = 'es';
  PERFORM pg_temp.assert_columns_preserved('section_translations', j_src, j_clone,
    ARRAY['id','section_id','created_at','updated_at']);

  -- page_translations (es): fresh id + new page_id + fresh timestamps.
  SELECT to_jsonb(t.*) INTO j_src   FROM page_translations t WHERE page_id = v_src AND locale = 'es';
  SELECT to_jsonb(t.*) INTO j_clone FROM page_translations t WHERE page_id = v_new AND locale = 'es';
  PERFORM pg_temp.assert_columns_preserved('page_translations', j_src, j_clone,
    ARRAY['id','page_id','created_at','updated_at']);

  -- blog_posts (post-1): fresh id + new page_id + fresh timestamps.
  SELECT to_jsonb(t.*) INTO j_src   FROM blog_posts t WHERE page_id = v_src AND slug = 'post-1';
  SELECT to_jsonb(t.*) INTO j_clone FROM blog_posts t WHERE page_id = v_new AND slug = 'post-1';
  PERFORM pg_temp.assert_columns_preserved('blog_posts', j_src, j_clone,
    ARRAY['id','page_id','created_at','updated_at']);

  -- Positive: translated label/description round-tripped onto the clone.
  IF (SELECT label FROM section_translations st WHERE st.section_id = v_clone_a AND st.locale = 'es') <> 'sec-a-es'
     OR (SELECT description FROM section_translations st WHERE st.section_id = v_clone_a AND st.locale = 'es') <> 'desc-a-es' THEN
    RAISE EXCEPTION 'clone dropped translated section label/description';
  END IF;
END $$;

ROLLBACK;
