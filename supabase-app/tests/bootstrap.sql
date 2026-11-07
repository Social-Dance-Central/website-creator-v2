-- Minimal Supabase platform contract for the festival app schema, in its OWN
-- database (scripts/test-db-security.sh creates `app_test`). The anon /
-- authenticated / service_role roles are cluster-wide and already exist (made by
-- supabase/tests/bootstrap.sql); everything here is per-database.
CREATE SCHEMA auth;
CREATE TABLE auth.users (
  id uuid PRIMARY KEY,
  email text,
  email_confirmed_at timestamptz,
  is_anonymous boolean NOT NULL DEFAULT false,
  raw_user_meta_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE FUNCTION auth.uid() RETURNS uuid
  LANGUAGE sql STABLE AS $$
    SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
  $$;
CREATE FUNCTION auth.jwt() RETURNS jsonb
  LANGUAGE sql STABLE AS $$
    SELECT coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb);
  $$;
GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION auth.jwt() TO anon, authenticated, service_role;
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

-- Behave like a CURRENT Supabase project: new public tables are NOT granted to
-- the API roles automatically ("Tables not exposed to Data and GraphQL API
-- automatically", enforced on all projects from 2026-10-30). Every privilege the
-- app needs — including service_role's, the published app server — must come
-- from supabase-app/migrations explicitly. Functions keep PostgreSQL's default
-- EXECUTE-to-PUBLIC, which the migrations revoke where it matters.
