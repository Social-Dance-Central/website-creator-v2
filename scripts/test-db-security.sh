#!/usr/bin/env bash
# Run real migration/RLS tests in a disposable PostgreSQL cluster. Never reads
# DATABASE_URL or connects to a developer's Supabase stack. Uses local PostgreSQL
# server binaries when installed, otherwise an isolated postgres:17 container.
set -euo pipefail

db_test_repo="$(cd "$(dirname "$0")/.." && pwd)"
if command -v pg_config >/dev/null 2>&1; then
  PATH="$(pg_config --bindir):$PATH"
fi
# A short, uniquely named socket directory avoids macOS's UNIX socket path limit.
db_test_root="$(mktemp -d /tmp/sdc-db-test.XXXXXX)"
db_test_container=""
cleanup() {
  if [ -n "$db_test_container" ]; then
    docker rm -f "$db_test_container" >/dev/null 2>&1 || true
  elif [ -d "$db_test_root/data" ]; then
    pg_ctl -D "$db_test_root/data" -m immediate -w stop >/dev/null 2>&1 || true
  fi
  rm -rf "$db_test_root"
}
trap cleanup EXIT

if command -v postgres >/dev/null 2>&1 && command -v initdb >/dev/null 2>&1 && \
   command -v pg_ctl >/dev/null 2>&1 && command -v psql >/dev/null 2>&1; then
  initdb -D "$db_test_root/data" --username=postgres --auth=trust --no-instructions >"$db_test_root/init.log" 2>&1 || {
    cat "$db_test_root/init.log" >&2
    exit 1
  }
  pg_ctl -D "$db_test_root/data" -l "$db_test_root/server.log" \
    -o "-F -h '' -k '$db_test_root' -p 55439" -w start >/dev/null || {
    cat "$db_test_root/server.log" >&2
    exit 1
  }
  # Explicit connection parameters override inherited PG* settings; TCP disabled.
  db_test_psql=(psql -X -q -v ON_ERROR_STOP=1 -h "$db_test_root" -p 55439 -U postgres -d postgres)
elif command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then
  db_test_container="sdc-db-test-${db_test_root##*.}"
  # No published ports or host mounts: this container contains only test data.
  docker run --rm -d --name "$db_test_container" \
    -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17 >/dev/null
  db_test_ready=false
  for ((db_test_attempt=0; db_test_attempt<150; db_test_attempt++)); do
    if docker exec "$db_test_container" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1; then
      db_test_ready=true
      break
    fi
    sleep 0.2
  done
  if [ "$db_test_ready" != true ]; then
    docker logs "$db_test_container" >&2
    exit 1
  fi
  db_test_psql=(docker exec -i "$db_test_container" psql -X -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -U postgres -d postgres)
else
  echo "Install PostgreSQL server binaries (including postgres), or start Docker." >&2
  exit 1
fi

"${db_test_psql[@]}" -f - < "$db_test_repo/supabase/tests/bootstrap.sql"
for db_test_migration in "$db_test_repo"/supabase/migrations/*.sql; do
  case "${db_test_migration##*/}" in
    20260910020000_page_navigation_constraints.sql)
      "${db_test_psql[@]}" -f - < "$db_test_repo/supabase/tests/blog-legacy-fixture.sql"
      "${db_test_psql[@]}" -f - < "$db_test_repo/supabase/tests/legacy-slug-fixture.sql" ;;
    20260911010000_allow_blog_landing_page.sql)
      "${db_test_psql[@]}" -f - < "$db_test_repo/supabase/tests/blog-navigation-before.sql" ;;
  esac
  "${db_test_psql[@]}" -f - < "$db_test_migration"
done
"${db_test_psql[@]}" -f - < "$db_test_repo/supabase/tests/blog-navigation.sql"
"${db_test_psql[@]}" -f - < "$db_test_repo/supabase/tests/page-route-rules.sql"
"${db_test_psql[@]}" -f - < "$db_test_repo/supabase/tests/security.sql"
"${db_test_psql[@]}" -f - < "$db_test_repo/supabase/tests/remediation.sql"
"${db_test_psql[@]}" -f - < "$db_test_repo/supabase/tests/clone-page.sql"
"${db_test_psql[@]}" -f - < "$db_test_repo/supabase/tests/admin-only-page-settings.sql"
"${db_test_psql[@]}" -f - < "$db_test_repo/supabase/tests/page-visit-stats.sql"
"${db_test_psql[@]}" -f - < "$db_test_repo/supabase/tests/page-visibility-checks.sql"
"${db_test_psql[@]}" -f - < "$db_test_repo/supabase/tests/page-search-setup-proposals.sql"
"${db_test_psql[@]}" -f - < "$db_test_repo/supabase/tests/page-draft-edits.sql"

"${db_test_psql[@]}" -f - < "$db_test_repo/supabase/tests/concurrent-section-writer.sql" \
  >"$db_test_root/concurrent-writer.log" 2>&1 &
db_test_writer_pid=$!
db_test_writer_ready=false
for ((db_test_attempt=0; db_test_attempt<100; db_test_attempt++)); do
  db_test_active="$("${db_test_psql[@]}" -At -c "SELECT EXISTS (
    SELECT 1 FROM pg_stat_activity
    WHERE application_name = 'sdc-security-collision-writer' AND state = 'active' AND query LIKE 'DO %'
  )")"
  if [ "$db_test_active" = t ]; then
    db_test_writer_ready=true
    break
  fi
  if ! kill -0 "$db_test_writer_pid" 2>/dev/null; then
    cat "$db_test_root/concurrent-writer.log" >&2
    exit 1
  fi
  sleep 0.05
done
if [ "$db_test_writer_ready" != true ]; then
  cat "$db_test_root/concurrent-writer.log" >&2
  echo "Concurrent foreign insert did not become ready." >&2
  exit 1
fi
"${db_test_psql[@]}" -f - < "$db_test_repo/supabase/tests/concurrent-section-reader.sql"
wait "$db_test_writer_pid" || {
  cat "$db_test_root/concurrent-writer.log" >&2
  exit 1
}
"${db_test_psql[@]}" -f - < "$db_test_repo/supabase/tests/concurrent-section-assertions.sql"
"${db_test_psql[@]}" -f - < "$db_test_repo/supabase/tests/collab-authority.sql"

# Festival app-backend schema (supabase-app/): its own database in the same
# disposable cluster, never mixed with the editor schema. setup.sql runs twice
# because admins may paste it again; it must be idempotent.
"${db_test_psql[@]}" -c "CREATE DATABASE app_test"
db_test_app_psql=("${db_test_psql[@]:0:${#db_test_psql[@]}-1}" app_test)
# The current app schema version = the highest migration number (scripts/__tests__/app-setup-sql.test.ts
# ties it to EXPECTED_APP_SCHEMA_VERSION), handed to the SQL tests as :app_version.
db_test_app_version=0
for db_test_app_migration in "$db_test_repo"/supabase-app/migrations/[0-9][0-9][0-9][0-9]_*.sql; do
  db_test_app_number="${db_test_app_migration##*/}"
  db_test_app_number=$((10#${db_test_app_number:0:4}))
  if [ "$db_test_app_number" -gt "$db_test_app_version" ]; then db_test_app_version=$db_test_app_number; fi
done
db_test_with_version() {
  printf '\\set app_version %s\n' "$db_test_app_version"
  cat "$1"
}
"${db_test_app_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/bootstrap.sql"
"${db_test_app_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_app_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
db_test_with_version "$db_test_repo/supabase-app/tests/rls.sql" | "${db_test_app_psql[@]}" -f -
"${db_test_app_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/identity.sql"
"${db_test_app_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/door-list.sql"
"${db_test_app_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/profile.sql"
"${db_test_app_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/friends.sql"
"${db_test_app_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/scoring.sql"
"${db_test_app_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/house-announcements.sql"
"${db_test_app_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/points-pool.sql"
"${db_test_app_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/surveys.sql"
# Once more after real data exists: one-time steps (schema 6's profile backfill) must not repeat.
"${db_test_app_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_app_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/rerun.sql"
# A re-run that fails partway (an error injected right after 0002, once 0001/0002 have
# re-created older definitions) must change nothing: setup.sql is ONE transaction.
if perl -pe 'print "select 1 / 0; -- injected failure (test-db-security.sh)\n" if /^-- \S+ 0003_service_role_grants\.sql/' \
  "$db_test_repo/supabase-app/setup.sql" | "${db_test_app_psql[@]}" -f - >"$db_test_root/partial-rerun.log" 2>&1; then
  echo "The setup re-run with an injected failure did not fail." >&2
  exit 1
fi
grep -q "division by zero" "$db_test_root/partial-rerun.log" || {
  cat "$db_test_root/partial-rerun.log" >&2
  exit 1
}
db_test_with_version "$db_test_repo/supabase-app/tests/partial-rerun.sql" | "${db_test_app_psql[@]}" -f -

# Upgrading a live schema-5 project: migrations 0001–0005, existing rows, then today's setup.sql.
"${db_test_psql[@]}" -c "CREATE DATABASE app_upgrade_test"
db_test_upgrade_psql=("${db_test_psql[@]:0:${#db_test_psql[@]}-1}" app_upgrade_test)
"${db_test_upgrade_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/bootstrap.sql"
for db_test_app_migration in "$db_test_repo"/supabase-app/migrations/000[1-5]_*.sql; do
  "${db_test_upgrade_psql[@]}" -f - < "$db_test_app_migration"
done
"${db_test_upgrade_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-5-fixture.sql"
"${db_test_upgrade_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-5.sql"

# Upgrading a live schema-6 project: migrations 0001–0006, existing rows, then today's setup.sql.
"${db_test_psql[@]}" -c "CREATE DATABASE app_upgrade6_test"
db_test_upgrade6_psql=("${db_test_psql[@]:0:${#db_test_psql[@]}-1}" app_upgrade6_test)
"${db_test_upgrade6_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/bootstrap.sql"
for db_test_app_migration in "$db_test_repo"/supabase-app/migrations/000[1-6]_*.sql; do
  "${db_test_upgrade6_psql[@]}" -f - < "$db_test_app_migration"
done
"${db_test_upgrade6_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-6-fixture.sql"
"${db_test_upgrade6_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade6_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-6.sql"

# Upgrading a live schema-7 project: migrations 0001–0007, an organizer and an attendee, then today's setup.sql.
"${db_test_psql[@]}" -c "CREATE DATABASE app_upgrade7_test"
db_test_upgrade7_psql=("${db_test_psql[@]:0:${#db_test_psql[@]}-1}" app_upgrade7_test)
"${db_test_upgrade7_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/bootstrap.sql"
for db_test_app_migration in "$db_test_repo"/supabase-app/migrations/000[1-7]_*.sql; do
  "${db_test_upgrade7_psql[@]}" -f - < "$db_test_app_migration"
done
"${db_test_upgrade7_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-7-fixture.sql"
"${db_test_upgrade7_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade7_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-7.sql"

# Upgrading a live schema-8 project: migrations 0001–0008, subscriptions without a push key and a sent reminder, then today's setup.sql.
"${db_test_psql[@]}" -c "CREATE DATABASE app_upgrade8_test"
db_test_upgrade8_psql=("${db_test_psql[@]:0:${#db_test_psql[@]}-1}" app_upgrade8_test)
"${db_test_upgrade8_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/bootstrap.sql"
for db_test_app_migration in "$db_test_repo"/supabase-app/migrations/000[1-8]_*.sql; do
  "${db_test_upgrade8_psql[@]}" -f - < "$db_test_app_migration"
done
"${db_test_upgrade8_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-8-fixture.sql"
"${db_test_upgrade8_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade8_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-8.sql"

# Upgrading a live schema-9 project: migrations 0001–0009, untyped announcements and an organizer, then today's setup.sql.
"${db_test_psql[@]}" -c "CREATE DATABASE app_upgrade9_test"
db_test_upgrade9_psql=("${db_test_psql[@]:0:${#db_test_psql[@]}-1}" app_upgrade9_test)
"${db_test_upgrade9_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/bootstrap.sql"
for db_test_app_migration in "$db_test_repo"/supabase-app/migrations/000[1-9]_*.sql; do
  "${db_test_upgrade9_psql[@]}" -f - < "$db_test_app_migration"
done
"${db_test_upgrade9_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-9-fixture.sql"
"${db_test_upgrade9_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade9_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-9.sql"

# Upgrading a live schema-10 project: migrations 0001–0010, an anonymous attendee at the old device cap, then today's setup.sql.
"${db_test_psql[@]}" -c "CREATE DATABASE app_upgrade10_test"
db_test_upgrade10_psql=("${db_test_psql[@]:0:${#db_test_psql[@]}-1}" app_upgrade10_test)
"${db_test_upgrade10_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/bootstrap.sql"
for db_test_app_migration in "$db_test_repo"/supabase-app/migrations/000[1-9]_*.sql "$db_test_repo"/supabase-app/migrations/0010_*.sql; do
  "${db_test_upgrade10_psql[@]}" -f - < "$db_test_app_migration"
done
"${db_test_upgrade10_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-10-fixture.sql"
"${db_test_upgrade10_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade10_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-10.sql"

# Upgrading a live schema-11 project: migrations 0001–0011, an account read by a password session and an oversized push key, then today's setup.sql.
"${db_test_psql[@]}" -c "CREATE DATABASE app_upgrade11_test"
db_test_upgrade11_psql=("${db_test_psql[@]:0:${#db_test_psql[@]}-1}" app_upgrade11_test)
"${db_test_upgrade11_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/bootstrap.sql"
for db_test_app_migration in "$db_test_repo"/supabase-app/migrations/000[1-9]_*.sql "$db_test_repo"/supabase-app/migrations/001[01]_*.sql; do
  "${db_test_upgrade11_psql[@]}" -f - < "$db_test_app_migration"
done
"${db_test_upgrade11_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-11-fixture.sql"
"${db_test_upgrade11_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade11_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-11.sql"

# Upgrading a live schema-12 project: migrations 0001–0012, an organizer and scores published the old way, then today's setup.sql.
"${db_test_psql[@]}" -c "CREATE DATABASE app_upgrade12_test"
db_test_upgrade12_psql=("${db_test_psql[@]:0:${#db_test_psql[@]}-1}" app_upgrade12_test)
"${db_test_upgrade12_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/bootstrap.sql"
for db_test_app_migration in "$db_test_repo"/supabase-app/migrations/000[1-9]_*.sql "$db_test_repo"/supabase-app/migrations/001[0-2]_*.sql; do
  "${db_test_upgrade12_psql[@]}" -f - < "$db_test_app_migration"
done
"${db_test_upgrade12_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-12-fixture.sql"
"${db_test_upgrade12_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade12_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-12.sql"

# Upgrading a live schema-13 project: migrations 0001–0013, attendees with legacy ticket ids and a band, then today's setup.sql twice.
"${db_test_psql[@]}" -c "CREATE DATABASE app_upgrade13_test"
db_test_upgrade13_psql=("${db_test_psql[@]:0:${#db_test_psql[@]}-1}" app_upgrade13_test)
"${db_test_upgrade13_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/bootstrap.sql"
for db_test_app_migration in "$db_test_repo"/supabase-app/migrations/000[1-9]_*.sql "$db_test_repo"/supabase-app/migrations/001[0-3]_*.sql; do
  "${db_test_upgrade13_psql[@]}" -f - < "$db_test_app_migration"
done
"${db_test_upgrade13_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-13-fixture.sql"
"${db_test_upgrade13_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade13_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade13_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-13.sql"

# Upgrading a live schema-14 project: migrations 0001–0014, a list imported with the five-argument import, then today's setup.sql.
"${db_test_psql[@]}" -c "CREATE DATABASE app_upgrade14_test"
db_test_upgrade14_psql=("${db_test_psql[@]:0:${#db_test_psql[@]}-1}" app_upgrade14_test)
"${db_test_upgrade14_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/bootstrap.sql"
for db_test_app_migration in "$db_test_repo"/supabase-app/migrations/000[1-9]_*.sql "$db_test_repo"/supabase-app/migrations/001[0-4]_*.sql; do
  "${db_test_upgrade14_psql[@]}" -f - < "$db_test_app_migration"
done
"${db_test_upgrade14_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-14-fixture.sql"
"${db_test_upgrade14_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade14_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-14.sql"

# Upgrading a live schema-15 project: migrations 0001–0015, a public profile set by hand, then today's setup.sql twice.
"${db_test_psql[@]}" -c "CREATE DATABASE app_upgrade15_test"
db_test_upgrade15_psql=("${db_test_psql[@]:0:${#db_test_psql[@]}-1}" app_upgrade15_test)
"${db_test_upgrade15_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/bootstrap.sql"
for db_test_app_migration in "$db_test_repo"/supabase-app/migrations/000[1-9]_*.sql "$db_test_repo"/supabase-app/migrations/001[0-5]_*.sql; do
  "${db_test_upgrade15_psql[@]}" -f - < "$db_test_app_migration"
done
"${db_test_upgrade15_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-15-fixture.sql"
"${db_test_upgrade15_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade15_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade15_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-15.sql"

# Upgrading a live schema-16 project: migrations 0001–0016, then today's setup.sql twice.
"${db_test_psql[@]}" -c "CREATE DATABASE app_upgrade16_test"
db_test_upgrade16_psql=("${db_test_psql[@]:0:${#db_test_psql[@]}-1}" app_upgrade16_test)
"${db_test_upgrade16_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/bootstrap.sql"
for db_test_app_migration in "$db_test_repo"/supabase-app/migrations/000[1-9]_*.sql "$db_test_repo"/supabase-app/migrations/001[0-6]_*.sql; do
  "${db_test_upgrade16_psql[@]}" -f - < "$db_test_app_migration"
done
"${db_test_upgrade16_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-16-fixture.sql"
"${db_test_upgrade16_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade16_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade16_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-16.sql"

# Upgrading a live schema-17 project: migrations 0001–0017, then today's setup.sql twice.
"${db_test_psql[@]}" -c "CREATE DATABASE app_upgrade17_test"
db_test_upgrade17_psql=("${db_test_psql[@]:0:${#db_test_psql[@]}-1}" app_upgrade17_test)
"${db_test_upgrade17_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/bootstrap.sql"
for db_test_app_migration in "$db_test_repo"/supabase-app/migrations/000[1-9]_*.sql "$db_test_repo"/supabase-app/migrations/001[0-7]_*.sql; do
  "${db_test_upgrade17_psql[@]}" -f - < "$db_test_app_migration"
done
"${db_test_upgrade17_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-17-fixture.sql"
"${db_test_upgrade17_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade17_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade17_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-17.sql"

# Upgrading a live schema-18 project: migrations 0001–0018, then today's setup.sql twice.
"${db_test_psql[@]}" -c "CREATE DATABASE app_upgrade18_test"
db_test_upgrade18_psql=("${db_test_psql[@]:0:${#db_test_psql[@]}-1}" app_upgrade18_test)
"${db_test_upgrade18_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/bootstrap.sql"
for db_test_app_migration in "$db_test_repo"/supabase-app/migrations/000[1-9]_*.sql "$db_test_repo"/supabase-app/migrations/001[0-8]_*.sql; do
  "${db_test_upgrade18_psql[@]}" -f - < "$db_test_app_migration"
done
"${db_test_upgrade18_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-18-fixture.sql"
"${db_test_upgrade18_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade18_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade18_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-18.sql"

# Upgrading a live schema-19 project: migrations 0001–0019, then today's setup.sql twice.
"${db_test_psql[@]}" -c "CREATE DATABASE app_upgrade19_test"
db_test_upgrade19_psql=("${db_test_psql[@]:0:${#db_test_psql[@]}-1}" app_upgrade19_test)
"${db_test_upgrade19_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/bootstrap.sql"
for db_test_app_migration in "$db_test_repo"/supabase-app/migrations/000[1-9]_*.sql "$db_test_repo"/supabase-app/migrations/001[0-9]_*.sql; do
  "${db_test_upgrade19_psql[@]}" -f - < "$db_test_app_migration"
done
"${db_test_upgrade19_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-19-fixture.sql"
"${db_test_upgrade19_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade19_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade19_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-19.sql"
# Upgrading a live schema-20 project: migrations 0001–0020, then today's setup.sql twice.
"${db_test_psql[@]}" -c "CREATE DATABASE app_upgrade20_test"
db_test_upgrade20_psql=("${db_test_psql[@]:0:${#db_test_psql[@]}-1}" app_upgrade20_test)
"${db_test_upgrade20_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/bootstrap.sql"
for db_test_app_migration in "$db_test_repo"/supabase-app/migrations/000[1-9]_*.sql "$db_test_repo"/supabase-app/migrations/001[0-9]_*.sql "$db_test_repo"/supabase-app/migrations/0020_*.sql; do
  "${db_test_upgrade20_psql[@]}" -f - < "$db_test_app_migration"
done
"${db_test_upgrade20_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-20-fixture.sql"
"${db_test_upgrade20_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade20_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade20_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-20.sql"
# Upgrading a live schema-21 project: migrations 0001–0021, then today's setup.sql twice.
"${db_test_psql[@]}" -c "CREATE DATABASE app_upgrade21_test"
db_test_upgrade21_psql=("${db_test_psql[@]:0:${#db_test_psql[@]}-1}" app_upgrade21_test)
"${db_test_upgrade21_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/bootstrap.sql"
for db_test_app_migration in "$db_test_repo"/supabase-app/migrations/000[1-9]_*.sql "$db_test_repo"/supabase-app/migrations/001[0-9]_*.sql "$db_test_repo"/supabase-app/migrations/002[01]_*.sql; do
  "${db_test_upgrade21_psql[@]}" -f - < "$db_test_app_migration"
done
"${db_test_upgrade21_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-21-fixture.sql"
"${db_test_upgrade21_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade21_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade21_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-21.sql"
# Upgrading a live schema-22 project: migrations 0001–0022, then today's setup.sql twice.
"${db_test_psql[@]}" -c "CREATE DATABASE app_upgrade22_test"
db_test_upgrade22_psql=("${db_test_psql[@]:0:${#db_test_psql[@]}-1}" app_upgrade22_test)
"${db_test_upgrade22_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/bootstrap.sql"
for db_test_app_migration in "$db_test_repo"/supabase-app/migrations/000[1-9]_*.sql "$db_test_repo"/supabase-app/migrations/001[0-9]_*.sql "$db_test_repo"/supabase-app/migrations/002[0-2]_*.sql; do
  "${db_test_upgrade22_psql[@]}" -f - < "$db_test_app_migration"
done
"${db_test_upgrade22_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-22-fixture.sql"
"${db_test_upgrade22_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade22_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade22_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-22.sql"
# Upgrading a live schema-23 project: migrations 0001–0023, then today's setup.sql twice.
"${db_test_psql[@]}" -c "CREATE DATABASE app_upgrade23_test"
db_test_upgrade23_psql=("${db_test_psql[@]:0:${#db_test_psql[@]}-1}" app_upgrade23_test)
"${db_test_upgrade23_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/bootstrap.sql"
for db_test_app_migration in "$db_test_repo"/supabase-app/migrations/000[1-9]_*.sql "$db_test_repo"/supabase-app/migrations/001[0-9]_*.sql "$db_test_repo"/supabase-app/migrations/002[0-3]_*.sql; do
  "${db_test_upgrade23_psql[@]}" -f - < "$db_test_app_migration"
done
"${db_test_upgrade23_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-23-fixture.sql"
"${db_test_upgrade23_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade23_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade23_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-23.sql"
# Upgrading a live schema-24 project: migrations 0001–0024, then today's setup.sql twice.
"${db_test_psql[@]}" -c "CREATE DATABASE app_upgrade24_test"
db_test_upgrade24_psql=("${db_test_psql[@]:0:${#db_test_psql[@]}-1}" app_upgrade24_test)
"${db_test_upgrade24_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/bootstrap.sql"
for db_test_app_migration in "$db_test_repo"/supabase-app/migrations/000[1-9]_*.sql "$db_test_repo"/supabase-app/migrations/001[0-9]_*.sql "$db_test_repo"/supabase-app/migrations/002[0-4]_*.sql; do
  "${db_test_upgrade24_psql[@]}" -f - < "$db_test_app_migration"
done
"${db_test_upgrade24_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-24-fixture.sql"
"${db_test_upgrade24_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade24_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade24_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-24.sql"
# Upgrading a live schema-25 project: migrations 0001–0025, then today's setup.sql twice.
"${db_test_psql[@]}" -c "CREATE DATABASE app_upgrade25_test"
db_test_upgrade25_psql=("${db_test_psql[@]:0:${#db_test_psql[@]}-1}" app_upgrade25_test)
"${db_test_upgrade25_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/bootstrap.sql"
for db_test_app_migration in "$db_test_repo"/supabase-app/migrations/000[1-9]_*.sql "$db_test_repo"/supabase-app/migrations/001[0-9]_*.sql "$db_test_repo"/supabase-app/migrations/002[0-5]_*.sql; do
  "${db_test_upgrade25_psql[@]}" -f - < "$db_test_app_migration"
done
"${db_test_upgrade25_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-25-fixture.sql"
"${db_test_upgrade25_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade25_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade25_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-25.sql"
# Upgrading a live schema-26 project: migrations 0001–0026, then today's setup.sql twice.
"${db_test_psql[@]}" -c "CREATE DATABASE app_upgrade26_test"
db_test_upgrade26_psql=("${db_test_psql[@]:0:${#db_test_psql[@]}-1}" app_upgrade26_test)
"${db_test_upgrade26_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/bootstrap.sql"
for db_test_app_migration in "$db_test_repo"/supabase-app/migrations/000[1-9]_*.sql "$db_test_repo"/supabase-app/migrations/001[0-9]_*.sql "$db_test_repo"/supabase-app/migrations/002[0-6]_*.sql; do
  "${db_test_upgrade26_psql[@]}" -f - < "$db_test_app_migration"
done
"${db_test_upgrade26_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-26-fixture.sql"
"${db_test_upgrade26_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade26_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade26_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-26.sql"
# Upgrading a live schema-27 project: migrations 0001–0027, then today's setup.sql twice.
"${db_test_psql[@]}" -c "CREATE DATABASE app_upgrade27_test"
db_test_upgrade27_psql=("${db_test_psql[@]:0:${#db_test_psql[@]}-1}" app_upgrade27_test)
"${db_test_upgrade27_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/bootstrap.sql"
for db_test_app_migration in "$db_test_repo"/supabase-app/migrations/000[1-9]_*.sql "$db_test_repo"/supabase-app/migrations/001[0-9]_*.sql "$db_test_repo"/supabase-app/migrations/002[0-7]_*.sql; do
  "${db_test_upgrade27_psql[@]}" -f - < "$db_test_app_migration"
done
"${db_test_upgrade27_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-27-fixture.sql"
"${db_test_upgrade27_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade27_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade27_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-27.sql"
# Upgrading a live schema-28 project: migrations 0001–0028, then today's setup.sql twice.
"${db_test_psql[@]}" -c "CREATE DATABASE app_upgrade28_test"
db_test_upgrade28_psql=("${db_test_psql[@]:0:${#db_test_psql[@]}-1}" app_upgrade28_test)
"${db_test_upgrade28_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/bootstrap.sql"
for db_test_app_migration in "$db_test_repo"/supabase-app/migrations/000[1-9]_*.sql "$db_test_repo"/supabase-app/migrations/001[0-9]_*.sql "$db_test_repo"/supabase-app/migrations/002[0-8]_*.sql; do
  "${db_test_upgrade28_psql[@]}" -f - < "$db_test_app_migration"
done
"${db_test_upgrade28_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-28-fixture.sql"
"${db_test_upgrade28_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade28_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade28_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-28.sql"

# Upgrading a live schema-29 project: migrations 0001–0029, then today's setup.sql twice.
"${db_test_psql[@]}" -c "CREATE DATABASE app_upgrade29_test"
db_test_upgrade29_psql=("${db_test_psql[@]:0:${#db_test_psql[@]}-1}" app_upgrade29_test)
"${db_test_upgrade29_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/bootstrap.sql"
for db_test_app_migration in "$db_test_repo"/supabase-app/migrations/000[1-9]_*.sql "$db_test_repo"/supabase-app/migrations/001[0-9]_*.sql "$db_test_repo"/supabase-app/migrations/002[0-9]_*.sql; do
  "${db_test_upgrade29_psql[@]}" -f - < "$db_test_app_migration"
done
"${db_test_upgrade29_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-29-fixture.sql"
"${db_test_upgrade29_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade29_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade29_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-29.sql"

# Upgrading a live schema-30 project: migrations 0001–0030, then today's setup.sql twice.
"${db_test_psql[@]}" -c "CREATE DATABASE app_upgrade30_test"
db_test_upgrade30_psql=("${db_test_psql[@]:0:${#db_test_psql[@]}-1}" app_upgrade30_test)
"${db_test_upgrade30_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/bootstrap.sql"
for db_test_app_migration in "$db_test_repo"/supabase-app/migrations/000[1-9]_*.sql "$db_test_repo"/supabase-app/migrations/001[0-9]_*.sql "$db_test_repo"/supabase-app/migrations/002[0-9]_*.sql "$db_test_repo"/supabase-app/migrations/0030_*.sql; do
  "${db_test_upgrade30_psql[@]}" -f - < "$db_test_app_migration"
done
"${db_test_upgrade30_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-30-fixture.sql"
"${db_test_upgrade30_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade30_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade30_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-30.sql"

# Upgrading a live schema-31 project: migrations 0001–0031, then today's setup.sql twice.
"${db_test_psql[@]}" -c "CREATE DATABASE app_upgrade31_test"
db_test_upgrade31_psql=("${db_test_psql[@]:0:${#db_test_psql[@]}-1}" app_upgrade31_test)
"${db_test_upgrade31_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/bootstrap.sql"
for db_test_app_migration in "$db_test_repo"/supabase-app/migrations/000[1-9]_*.sql "$db_test_repo"/supabase-app/migrations/001[0-9]_*.sql "$db_test_repo"/supabase-app/migrations/002[0-9]_*.sql "$db_test_repo"/supabase-app/migrations/0030_*.sql "$db_test_repo"/supabase-app/migrations/0031_*.sql; do
  "${db_test_upgrade31_psql[@]}" -f - < "$db_test_app_migration"
done
"${db_test_upgrade31_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-31-fixture.sql"
"${db_test_upgrade31_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade31_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade31_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-31.sql"

# Upgrading a live schema-32 project: migrations 0001–0032, then today's setup.sql twice.
"${db_test_psql[@]}" -c "CREATE DATABASE app_upgrade32_test"
db_test_upgrade32_psql=("${db_test_psql[@]:0:${#db_test_psql[@]}-1}" app_upgrade32_test)
"${db_test_upgrade32_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/bootstrap.sql"
for db_test_app_migration in "$db_test_repo"/supabase-app/migrations/000[1-9]_*.sql "$db_test_repo"/supabase-app/migrations/001[0-9]_*.sql "$db_test_repo"/supabase-app/migrations/002[0-9]_*.sql "$db_test_repo"/supabase-app/migrations/003[012]_*.sql; do
  "${db_test_upgrade32_psql[@]}" -f - < "$db_test_app_migration"
done
"${db_test_upgrade32_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-32-fixture.sql"
"${db_test_upgrade32_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade32_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade32_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-32.sql"

# Upgrading a live schema-33 project: migrations 0001–0033, then today's setup.sql twice.
"${db_test_psql[@]}" -c "CREATE DATABASE app_upgrade33_test"
db_test_upgrade33_psql=("${db_test_psql[@]:0:${#db_test_psql[@]}-1}" app_upgrade33_test)
"${db_test_upgrade33_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/bootstrap.sql"
for db_test_app_migration in "$db_test_repo"/supabase-app/migrations/000[1-9]_*.sql "$db_test_repo"/supabase-app/migrations/001[0-9]_*.sql "$db_test_repo"/supabase-app/migrations/002[0-9]_*.sql "$db_test_repo"/supabase-app/migrations/003[0-3]_*.sql; do
  "${db_test_upgrade33_psql[@]}" -f - < "$db_test_app_migration"
done
"${db_test_upgrade33_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-33-fixture.sql"
"${db_test_upgrade33_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade33_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade33_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-33.sql"

# Upgrading a live schema-34 project: migrations 0001–0034, then today's setup.sql twice.
"${db_test_psql[@]}" -c "CREATE DATABASE app_upgrade34_test"
db_test_upgrade34_psql=("${db_test_psql[@]:0:${#db_test_psql[@]}-1}" app_upgrade34_test)
"${db_test_upgrade34_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/bootstrap.sql"
for db_test_app_migration in "$db_test_repo"/supabase-app/migrations/000[1-9]_*.sql "$db_test_repo"/supabase-app/migrations/001[0-9]_*.sql "$db_test_repo"/supabase-app/migrations/002[0-9]_*.sql "$db_test_repo"/supabase-app/migrations/003[0-4]_*.sql; do
  "${db_test_upgrade34_psql[@]}" -f - < "$db_test_app_migration"
done
"${db_test_upgrade34_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-34-fixture.sql"
"${db_test_upgrade34_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade34_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade34_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-34.sql"

# Upgrading a live schema-35 project: migrations 0001–0035, then today's setup.sql twice.
"${db_test_psql[@]}" -c "CREATE DATABASE app_upgrade35_test"
db_test_upgrade35_psql=("${db_test_psql[@]:0:${#db_test_psql[@]}-1}" app_upgrade35_test)
"${db_test_upgrade35_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/bootstrap.sql"
for db_test_app_migration in "$db_test_repo"/supabase-app/migrations/000[1-9]_*.sql "$db_test_repo"/supabase-app/migrations/001[0-9]_*.sql "$db_test_repo"/supabase-app/migrations/002[0-9]_*.sql "$db_test_repo"/supabase-app/migrations/003[0-5]_*.sql; do
  "${db_test_upgrade35_psql[@]}" -f - < "$db_test_app_migration"
done
"${db_test_upgrade35_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-35-fixture.sql"
"${db_test_upgrade35_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade35_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade35_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-35.sql"

# Upgrading a live schema-36 project: migrations 0001–0036, then today's setup.sql twice.
"${db_test_psql[@]}" -c "CREATE DATABASE app_upgrade36_test"
db_test_upgrade36_psql=("${db_test_psql[@]:0:${#db_test_psql[@]}-1}" app_upgrade36_test)
"${db_test_upgrade36_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/bootstrap.sql"
for db_test_app_migration in "$db_test_repo"/supabase-app/migrations/000[1-9]_*.sql "$db_test_repo"/supabase-app/migrations/001[0-9]_*.sql "$db_test_repo"/supabase-app/migrations/002[0-9]_*.sql "$db_test_repo"/supabase-app/migrations/003[0-6]_*.sql; do
  "${db_test_upgrade36_psql[@]}" -f - < "$db_test_app_migration"
done
"${db_test_upgrade36_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-36-fixture.sql"
"${db_test_upgrade36_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade36_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade36_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-36.sql"

# Upgrading a live schema-37 project: migrations 0001–0037, then today's setup.sql twice.
"${db_test_psql[@]}" -c "CREATE DATABASE app_upgrade37_test"
db_test_upgrade37_psql=("${db_test_psql[@]:0:${#db_test_psql[@]}-1}" app_upgrade37_test)
"${db_test_upgrade37_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/bootstrap.sql"
for db_test_app_migration in "$db_test_repo"/supabase-app/migrations/000[1-9]_*.sql "$db_test_repo"/supabase-app/migrations/001[0-9]_*.sql "$db_test_repo"/supabase-app/migrations/002[0-9]_*.sql "$db_test_repo"/supabase-app/migrations/003[0-7]_*.sql; do
  "${db_test_upgrade37_psql[@]}" -f - < "$db_test_app_migration"
done
"${db_test_upgrade37_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-37-fixture.sql"
"${db_test_upgrade37_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade37_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade37_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-37.sql"

# Upgrading a live schema-38 project: migrations 0001–0038, then today's setup.sql twice.
"${db_test_psql[@]}" -c "CREATE DATABASE app_upgrade38_test"
db_test_upgrade38_psql=("${db_test_psql[@]:0:${#db_test_psql[@]}-1}" app_upgrade38_test)
"${db_test_upgrade38_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/bootstrap.sql"
for db_test_app_migration in "$db_test_repo"/supabase-app/migrations/000[1-9]_*.sql "$db_test_repo"/supabase-app/migrations/001[0-9]_*.sql "$db_test_repo"/supabase-app/migrations/002[0-9]_*.sql "$db_test_repo"/supabase-app/migrations/003[0-8]_*.sql; do
  "${db_test_upgrade38_psql[@]}" -f - < "$db_test_app_migration"
done
"${db_test_upgrade38_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-38-fixture.sql"
"${db_test_upgrade38_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade38_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade38_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-38.sql"

# Upgrading a live schema-39 project: migrations 0001–0039, then today's setup.sql twice.
"${db_test_psql[@]}" -c "CREATE DATABASE app_upgrade39_test"
db_test_upgrade39_psql=("${db_test_psql[@]:0:${#db_test_psql[@]}-1}" app_upgrade39_test)
"${db_test_upgrade39_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/bootstrap.sql"
for db_test_app_migration in "$db_test_repo"/supabase-app/migrations/000[1-9]_*.sql "$db_test_repo"/supabase-app/migrations/001[0-9]_*.sql "$db_test_repo"/supabase-app/migrations/002[0-9]_*.sql "$db_test_repo"/supabase-app/migrations/003[0-9]_*.sql; do
  "${db_test_upgrade39_psql[@]}" -f - < "$db_test_app_migration"
done
"${db_test_upgrade39_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-39-fixture.sql"
"${db_test_upgrade39_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade39_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade39_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-39.sql"
# Upgrading a live schema-40 project: migrations 0001–0040, then today's setup.sql twice.
"${db_test_psql[@]}" -c "CREATE DATABASE app_upgrade40_test"
db_test_upgrade40_psql=("${db_test_psql[@]:0:${#db_test_psql[@]}-1}" app_upgrade40_test)
"${db_test_upgrade40_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/bootstrap.sql"
for db_test_app_migration in "$db_test_repo"/supabase-app/migrations/000[1-9]_*.sql "$db_test_repo"/supabase-app/migrations/001[0-9]_*.sql "$db_test_repo"/supabase-app/migrations/002[0-9]_*.sql "$db_test_repo"/supabase-app/migrations/003[0-9]_*.sql "$db_test_repo"/supabase-app/migrations/0040_*.sql; do
  "${db_test_upgrade40_psql[@]}" -f - < "$db_test_app_migration"
done
"${db_test_upgrade40_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-40-fixture.sql"
"${db_test_upgrade40_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade40_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade40_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-40.sql"
# Upgrading a live schema-41 project: migrations 0001–0041, then today's setup.sql twice.
"${db_test_psql[@]}" -c "CREATE DATABASE app_upgrade41_test"
db_test_upgrade41_psql=("${db_test_psql[@]:0:${#db_test_psql[@]}-1}" app_upgrade41_test)
"${db_test_upgrade41_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/bootstrap.sql"
for db_test_app_migration in "$db_test_repo"/supabase-app/migrations/000[1-9]_*.sql "$db_test_repo"/supabase-app/migrations/001[0-9]_*.sql "$db_test_repo"/supabase-app/migrations/002[0-9]_*.sql "$db_test_repo"/supabase-app/migrations/003[0-9]_*.sql "$db_test_repo"/supabase-app/migrations/0040_*.sql "$db_test_repo"/supabase-app/migrations/0041_*.sql; do
  "${db_test_upgrade41_psql[@]}" -f - < "$db_test_app_migration"
done
"${db_test_upgrade41_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-41-fixture.sql"
"${db_test_upgrade41_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade41_psql[@]}" -f - < "$db_test_repo/supabase-app/setup.sql"
"${db_test_upgrade41_psql[@]}" -f - < "$db_test_repo/supabase-app/tests/upgrade-from-41.sql"
echo "Database security tests passed (disposable PostgreSQL cluster)."
