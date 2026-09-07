#!/usr/bin/env bash
#
# Seed the LOCAL Supabase stack with pages across every role so the editor's
# RoleBadge tones (owner / admin / editor / viewer) are all visible in the page
# menu. Idempotent — safe to re-run.
#
#   owner            → a page you own (pages_v2.owner_id = you)
#   admin/editor/    → a page owned by a SECOND user, with an accepted
#   viewer             page_collaborators row granting you that role
#
# Prereqs: `supabase start` running + the primary user already seeded
# (scripts/seed-local.sh). Usage: ./scripts/seed-roles-local.sh [your-email]
#
set -euo pipefail

EMAIL="${1:-rodrigo@rodrigomompo.com}"
OTHER_EMAIL="collab-owner@example.com"   # the "someone else" who owns shared pages

eval "$(supabase status -o env | sed 's/^/export /')"
: "${API_URL:?supabase is not running — run 'supabase start' first}"
: "${SERVICE_ROLE_KEY:?}" "${DB_URL:?}"

create_user() {
  curl -s -X POST "$API_URL/auth/v1/admin/users" \
    -H "apikey: $SERVICE_ROLE_KEY" -H "Authorization: Bearer $SERVICE_ROLE_KEY" \
    -H "Content-Type: application/json" \
    -d "{\"email\":\"$1\",\"email_confirm\":true}" >/dev/null || true
}
echo "→ Ensuring users exist ($EMAIL + $OTHER_EMAIL)…"
create_user "$EMAIL"
create_user "$OTHER_EMAIL"

echo "→ Seeding role-demo pages (idempotent)…"
psql "$DB_URL" -v ON_ERROR_STOP=1 -v email="$EMAIL" -v other="$OTHER_EMAIL" <<'SQL'
SELECT set_config('app.seed_email',  :'email', false);
SELECT set_config('app.other_email', :'other', false);
DO $$
DECLARE
  uid uuid; oid uuid; pid uuid; owner_uid uuid; rec record;
BEGIN
  SELECT id INTO uid FROM auth.users WHERE email = current_setting('app.seed_email');
  SELECT id INTO oid FROM auth.users WHERE email = current_setting('app.other_email');
  IF uid IS NULL OR oid IS NULL THEN RAISE EXCEPTION 'seed users not found'; END IF;

  FOR rec IN SELECT * FROM (VALUES
    ('role-owner-1',  'self',  'Owner — Main site',        NULL::text),
    ('role-owner-2',  'self',  'Owner — Landing page',     NULL::text),
    ('role-admin-1',  'other', 'Admin — Shared clinic',    'admin'),
    ('role-editor-1', 'other', 'Editor — Team blog',       'editor'),
    ('role-viewer-1', 'other', 'Viewer — Read-only site',  'viewer')
  ) AS t(slug, ownerkind, title, collab)
  LOOP
    owner_uid := CASE WHEN rec.ownerkind = 'self' THEN uid ELSE oid END;

    SELECT id INTO pid FROM pages_v2 WHERE slug = rec.slug;
    IF pid IS NULL THEN
      INSERT INTO pages_v2 (owner_id, slug, status, default_locale, hero_layout, hero_content)
      VALUES (owner_uid, rec.slug, 'draft', 'en', 'centered',
              jsonb_build_object('title', rec.title, 'tagline', ''))
      RETURNING id INTO pid;
      INSERT INTO page_settings (page_id, settings) VALUES (pid, '{}'::jsonb);
      RAISE NOTICE 'created % (%)', rec.slug, rec.title;
    ELSE
      RAISE NOTICE '% already present — leaving page as-is', rec.slug;
    END IF;

    IF rec.collab IS NOT NULL THEN
      INSERT INTO page_collaborators (page_id, user_id, role, accepted_at)
      VALUES (pid, uid, rec.collab, now())
      ON CONFLICT (page_id, user_id) DO UPDATE SET role = EXCLUDED.role, accepted_at = now();
    END IF;
  END LOOP;
END $$;
SQL

echo
echo "✓ Done. Reload the editor page menu — you should now see owner / admin / editor / viewer tags."
