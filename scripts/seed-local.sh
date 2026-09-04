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

echo "→ Seeding demo page + sections (idempotent)…"
psql "$DB_URL" -v ON_ERROR_STOP=1 -v email="$EMAIL" <<'SQL'
-- psql interpolates :'email' here (outside the dollar-quoted block) into a GUC
-- the DO block can read via current_setting.
SELECT set_config('app.seed_email', :'email', false);
DO $$
DECLARE uid uuid; pid uuid;
BEGIN
  SELECT id INTO uid FROM auth.users WHERE email = current_setting('app.seed_email');
  IF uid IS NULL THEN RAISE EXCEPTION 'user % not found', current_setting('app.seed_email'); END IF;

  -- Skip if the demo page already exists for this user.
  SELECT id INTO pid FROM pages_v2 WHERE owner_id = uid AND slug = 'demo';
  IF pid IS NOT NULL THEN
    RAISE NOTICE 'demo page already present (%) — nothing to do', pid;
    RETURN;
  END IF;

  INSERT INTO pages_v2 (owner_id, slug, status, default_locale, hero_layout, hero_content)
  VALUES (uid, 'demo', 'draft', 'en', 'centered',
          '{"title":"Demo Landing Page","tagline":"Test the + between sections"}'::jsonb)
  RETURNING id INTO pid;

  INSERT INTO page_settings (page_id, settings) VALUES (pid, '{}'::jsonb);

  -- The maybe_assign_initial_admin trigger grants admin to bootstrap emails on
  -- this first page insert, so the user can administer pages in the editor.
  INSERT INTO sections (page_id, type, layout, sort_order, visible, label, description, content, design) VALUES
    (pid, 'about',      'card',       0, true, 'Welcome',    'First section',  '{"text":"<p>This is the welcome section. Hover the gap below me.</p>","alignment":"left"}'::jsonb, '{}'::jsonb),
    (pid, 'about',      'card',       1, true, 'Our Story',  'Second section', '{"text":"<p>Story content goes here.</p>","alignment":"left"}'::jsonb, '{}'::jsonb),
    (pid, 'highlights', 'full-width', 2, true, 'Highlights', 'Third section',  '{"items":[{"title":"Fast","description":"Quick to use"},{"title":"Simple","description":"Easy to learn"}]}'::jsonb, '{}'::jsonb),
    (pid, 'about',      'card',       3, true, 'Contact',    'Last section',   '{"text":"<p>Reach out anytime.</p>","alignment":"center"}'::jsonb, '{}'::jsonb);

  RAISE NOTICE 'seeded demo page % with 4 sections', pid;
END $$;
SQL

echo
echo "✓ Done. Sign in at http://localhost:8080/signin with: $EMAIL"
echo "  The magic-link email is captured by Mailpit — open: ${MAILPIT_URL:-http://127.0.0.1:54324}"
