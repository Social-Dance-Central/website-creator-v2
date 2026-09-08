#!/usr/bin/env bash
#
# Seed the LOCAL Supabase stack with an admin user + a demo page so the editor
# is testable end-to-end. Idempotent — safe to re-run.
#
# Prerequisites: `supabase start` must be running (see docs/LOCAL_DEVELOPMENT.md).
# Usage:        ./scripts/seed-local.sh [email]
#
set -euo pipefail

EMAIL="${1:-rodrigo@rodrigomompo.com}"

# Pull live connection details + keys from the running stack (works on any machine).
eval "$(supabase status -o env | sed 's/^/export /')"
: "${API_URL:?supabase is not running — run 'supabase start' first}"
: "${SERVICE_ROLE_KEY:?}" "${PUBLISHABLE_KEY:?}" "${DB_URL:?}"

echo "→ Ensuring auth user '$EMAIL' exists…"
curl -s -X POST "$API_URL/auth/v1/admin/users" \
  -H "apikey: $SERVICE_ROLE_KEY" -H "Authorization: Bearer $SERVICE_ROLE_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"$EMAIL\",\"email_confirm\":true}" >/dev/null || true

echo "→ Seeding the kitchen-sink demo page (all section types · all page types · blogs)…"
psql "$DB_URL" -v ON_ERROR_STOP=1 -v email="$EMAIL" <<'SQL'
-- psql interpolates :'email' here (outside the dollar-quoted block) into a GUC
-- the DO block can read via current_setting.
SELECT set_config('app.seed_email', :'email', false);
DO $$
DECLARE
  uid uuid; pid uuid; subpage_id uuid;
BEGIN
  SELECT id INTO uid FROM auth.users WHERE email = current_setting('app.seed_email');
  IF uid IS NULL THEN RAISE EXCEPTION 'user % not found', current_setting('app.seed_email'); END IF;

  -- The official local test seed: one section of EVERY type, a page node of each
  -- nav kind (sub-page · submenu · hidden), and several blog posts. Idempotent —
  -- re-running REPLACES the demo page's sections + posts so it always matches this
  -- canonical set (it is a throwaway test page; don't hand-edit and expect it kept).
  SELECT id INTO pid FROM pages_v2 WHERE owner_id = uid AND slug = 'demo';
  IF pid IS NULL THEN
    -- First insert also fires maybe_assign_initial_admin, granting admin to the
    -- bootstrap email so the editor's admin surfaces are testable.
    INSERT INTO pages_v2 (owner_id, slug, status, default_locale, hero_layout, hero_content)
    VALUES (uid, 'demo', 'draft', 'en', 'centered',
            '{"title":"Kitchen-Sink Demo","tagline":"One of every section, every page type, and a few blog posts"}'::jsonb)
    RETURNING id INTO pid;
    INSERT INTO page_settings (page_id, settings) VALUES (pid, '{}'::jsonb);
  END IF;

  -- Idempotent refresh.
  DELETE FROM sections   WHERE page_id = pid;
  DELETE FROM blog_posts WHERE page_id = pid;

  -- ── Page nodes (all nav kinds) — a page node is a `metadata` section whose nav
  --    fields live in the `design` jsonb (see src/lib/page-nodes.ts). ────────────
  INSERT INTO sections (page_id, type, layout, sort_order, visible, label, content, design)
  VALUES (pid, 'metadata', 'card', 100, true, 'About (sub-page)', '{}'::jsonb,
          '{"navigation_mode":"page","page_slug":"about"}'::jsonb)
  RETURNING id INTO subpage_id;

  INSERT INTO sections (page_id, type, layout, sort_order, visible, label, content, design) VALUES
    (pid, 'metadata', 'card', 101, true, 'More (submenu)',   '{}'::jsonb, '{"navigation_mode":"submenu"}'::jsonb),
    (pid, 'metadata', 'card', 102, true, 'Secret (hidden)',  '{}'::jsonb, '{"navigation_mode":"hidden","hidden_location":"page","page_slug":"secret"}'::jsonb);

  -- ── One CONTENT section of EVERY type on the Main page. `content:{}` is valid for
  --    every type (all per-type content schemas are all-optional passthrough), so
  --    nothing renders broken. `empty` is intentionally omitted — it is a TS-only
  --    type and NOT a value of the section_type_v2 DB enum (would error). ──────────
  INSERT INTO sections (page_id, type, layout, sort_order, visible, label, content, design) VALUES
    (pid, 'hero',             'full-width',  0, true, 'Hero',             '{}'::jsonb, '{}'::jsonb),
    (pid, 'about',            'card',        1, true, 'About',            '{}'::jsonb, '{}'::jsonb),
    (pid, 'highlights',       'full-width',  2, true, 'Highlights',       '{}'::jsonb, '{}'::jsonb),
    (pid, 'info',             'card',        3, true, 'FAQ',              '{}'::jsonb, '{}'::jsonb),
    (pid, 'attributes',       'card',        4, true, 'Attributes',       '{}'::jsonb, '{}'::jsonb),
    (pid, 'testimonials',     'card',        5, true, 'Testimonials',     '{}'::jsonb, '{}'::jsonb),
    (pid, 'blog',             'card',        6, true, 'Blog',             '{}'::jsonb, '{}'::jsonb),
    (pid, 'countdown',        'card',        7, true, 'Countdown',        '{}'::jsonb, '{}'::jsonb),
    (pid, 'gallery',          'card',        8, true, 'Gallery',          '{}'::jsonb, '{}'::jsonb),
    (pid, 'image',            'card',        9, true, 'Image',            '{}'::jsonb, '{}'::jsonb),
    (pid, 'video',            'card',       10, true, 'Video',            '{}'::jsonb, '{}'::jsonb),
    (pid, 'downloads',        'card',       11, true, 'Downloads',        '{}'::jsonb, '{}'::jsonb),
    (pid, 'links',            'card',       12, true, 'Links',            '{}'::jsonb, '{}'::jsonb),
    (pid, 'button',           'card',       13, true, 'Button',           '{}'::jsonb, '{}'::jsonb),
    (pid, 'enhanced_gallery', 'full-width', 14, true, 'Enhanced gallery', '{}'::jsonb, '{}'::jsonb),
    (pid, 'location',         'card',       15, true, 'Location',         '{}'::jsonb, '{}'::jsonb),
    (pid, 'details',          'card',       16, true, 'Details',          '{}'::jsonb, '{}'::jsonb),
    (pid, 'pricing',          'card',       17, true, 'Pricing',          '{}'::jsonb, '{}'::jsonb),
    (pid, 'form',             'card',       18, true, 'Form',             '{}'::jsonb, '{}'::jsonb),
    (pid, 'ticket_tailor',    'card',       19, true, 'Ticket Tailor',    '{}'::jsonb, '{}'::jsonb),
    (pid, 'html_block',       'card',       20, true, 'HTML block',       '{}'::jsonb, '{}'::jsonb),
    (pid, 'script',           'card',       21, true, 'Script',           '{}'::jsonb, '{}'::jsonb),
    (pid, 'shortcode',        'card',       22, true, 'Shortcode',        '{}'::jsonb, '{}'::jsonb);

  -- ── A couple of sections assigned to the sub-page (so it isn't empty). Assignment
  --    is `navigation_mode:hidden · hidden_location:parent · hidden_parent_id`. ────
  INSERT INTO sections (page_id, type, layout, sort_order, visible, label, content, design) VALUES
    (pid, 'about',   'card', 30, true, 'Sub-page intro',
       '{}'::jsonb, jsonb_build_object('navigation_mode','hidden','hidden_location','parent','hidden_parent_id', subpage_id::text)),
    (pid, 'gallery', 'card', 31, true, 'Sub-page gallery',
       '{}'::jsonb, jsonb_build_object('navigation_mode','hidden','hidden_location','parent','hidden_parent_id', subpage_id::text));

  -- ── Several blog posts (mix of published + draft). `tags` is a text[] column. ───
  INSERT INTO blog_posts (page_id, slug, title, content, excerpt, author, tags, published, published_at) VALUES
    (pid, 'welcome-to-the-demo', 'Welcome to the demo',      '<p>The first post — everything you need to test the blog list + detail views.</p>', 'A short intro post.',        'Demo Author',  ARRAY['news','welcome'], true,  now()),
    (pid, 'second-published',    'A second published post',  '<p>More content, another published post.</p>',                                       'Another published post.',    'Demo Author',  ARRAY['updates'],        true,  now() - interval '2 days'),
    (pid, 'events-recap',        'Events recap',             '<p>A recap of recent events.</p>',                                                   'Recap of the latest events.','Guest Writer', ARRAY['events','recap'], true,  now() - interval '9 days'),
    (pid, 'draft-in-progress',   'A draft in progress',      '<p>This one is still a draft and should show the DRAFT badge.</p>',                  'Still being written.',       'Demo Author',  ARRAY['draft'],          false, NULL);

  RAISE NOTICE 'seeded kitchen-sink demo page %: 23 content sections + 3 page nodes (+2 sub-page sections) + 4 blog posts', pid;
END $$;
SQL

echo
echo "✓ Done. Sign in at http://localhost:8080/signin with: $EMAIL"
echo "  The magic-link email is captured by Mailpit — open: ${MAILPIT_URL:-http://127.0.0.1:54324}"
