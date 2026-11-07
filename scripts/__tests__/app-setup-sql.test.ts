// @vitest-environment node
/* eslint-disable security/detect-non-literal-regexp -- patterns are built from the schema's own table names, not input */
/**
 * Static guards on the festival app-backend schema (supabase-app/). The real
 * authorization behaviour is exercised against PostgreSQL by
 * supabase-app/tests/rls.sql (npm run test:db:security); these checks are cheap
 * text rules that run with the normal suite.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { APP_BACKEND_TABLES, EXPECTED_APP_SCHEMA_VERSION } from "../../server/shared/app-backend";
import { buildAppSetupSql, FIRST_ORGANIZER_PLACEHOLDER, migrationBody } from "../build-app-setup-sql.mjs";
import { FIRST_ORGANIZER_PLACEHOLDER as EDITOR_PLACEHOLDER } from "../../src/lib/editor/app-backend-setup";
import { PUSH_AUTH_MAX, PUSH_ENDPOINT_RE, PUSH_P256DH_MAX } from "../../src/lib/public/attendee-api";

const dir = join(process.cwd(), "supabase-app");
const migrations = readdirSync(join(dir, "migrations")).filter((f) => f.endsWith(".sql")).sort();
const sql = migrations.map((f) => readFileSync(join(dir, "migrations", f), "utf8")).join("\n").toLowerCase();
const createdTables = [...sql.matchAll(/create table if not exists public\.(\w+)/g)].map((m) => m[1]);

/** Tables no client role may touch at all (app server / SQL editor only). */
const SERVICE_ONLY = ["app_organizers", "reminders_sent", "account_emails", "link_rejections", "claim_tokens", "claim_failures"];
/** Tables clients may read (under RLS) but never write. */
const CLIENT_READ_ONLY = ["app_schema_version", "announcement_deliveries"];

function grantsTo(table: string, role: "anon" | "authenticated"): string[] {
  const out: string[] = [];
  for (const m of sql.matchAll(/grant ([^;]+?) on (?:table )?([^;]+?) to ([^;]+);/g)) {
    const tables = (m[2] ?? "").split(",").map((t) => t.trim());
    const roles = (m[3] ?? "").split(",").map((r) => r.trim());
    if (tables.includes(`public.${table}`) && roles.includes(role)) out.push((m[1] ?? "").trim());
  }
  return out;
}

describe("supabase-app schema", () => {
  it("bundles every migration into the committed setup.sql (run node scripts/build-app-setup-sql.mjs)", () => {
    expect(readFileSync(join(dir, "setup.sql"), "utf8")).toBe(buildAppSetupSql(dir));
  });

  it("lists every migration, in order, with its schema version in the README table", () => {
    // The schema-bump recipe's last step (AGENTS.md) is easy to forget: the README is what an
    // admin reads to know what an upgrade does.
    const readme = readFileSync(join(dir, "README.md"), "utf8");
    const rows = [...readme.matchAll(/^\| `migrations\/(\d{4}_[\w-]+\.sql)` \| Schema version (\d+):/gm)];
    expect(rows.map((m) => m[1])).toEqual(migrations);
    expect(rows.map((m) => Number(m[2]))).toEqual(migrations.map((f) => Number(f.slice(0, 4))));
  });

  it("ends setup.sql with the first-organizer line the editor fills in", () => {
    expect(EDITOR_PLACEHOLDER).toBe(FIRST_ORGANIZER_PLACEHOLDER);
    expect(readFileSync(join(dir, "setup.sql"), "utf8").trimEnd().endsWith(FIRST_ORGANIZER_PLACEHOLDER)).toBe(true);
  });

  it("creates exactly the tables the health check expects", () => {
    expect([...createdTables].sort()).toEqual([...APP_BACKEND_TABLES].sort());
  });

  it("records, as its highest migration, exactly the schema version the editor expects", () => {
    // `toContain(values (N))` passed whenever ANY migration inserted N; a forgotten bump of
    // EXPECTED_APP_SCHEMA_VERSION (or a migration that skips it) must fail instead.
    const inserted = [...sql.matchAll(/insert into public\.app_schema_version \(version\) values \((\d+)\)/g)].map((m) => Number(m[1]));
    expect(inserted.length).toBe(migrations.length);
    expect(Math.max(...inserted)).toBe(EXPECTED_APP_SCHEMA_VERSION);
    // Each migration NNNN_ records version NNNN.
    expect(inserted).toEqual(migrations.map((f) => Number(f.slice(0, 4))));
  });

  it.each(APP_BACKEND_TABLES)("enables RLS on %s and revokes Supabase's default client grants", (table) => {
    expect(sql).toMatch(new RegExp(`alter table public\\.${table} enable row level security`));
    expect(sql).toMatch(new RegExp(`revoke all on [^;]*public\\.${table}\\b[^;]* from anon, authenticated`));
  });

  it.each(SERVICE_ONLY)("gives client roles no privileges or policies on service-only %s", (table) => {
    expect(grantsTo(table, "anon")).toEqual([]);
    expect(grantsTo(table, "authenticated")).toEqual([]);
    expect(sql).not.toMatch(new RegExp(`create policy \\w+ on public\\.${table}\\b`));
  });

  it.each(CLIENT_READ_ONLY)("never grants write privileges on %s to client roles", (table) => {
    for (const role of ["anon", "authenticated"] as const) {
      for (const grant of grantsTo(table, role)) expect(grant).toBe("select");
    }
  });

  it.each(APP_BACKEND_TABLES)("never grants write privileges on %s to anon (signed-out visitors)", (table) => {
    for (const grant of grantsTo(table, "anon")) expect(grant).toBe("select");
  });

  it("lets only organizers write announcements and live scores", () => {
    for (const table of ["announcements", "live_scores", "live_scores_meta"]) {
      const writes = [...sql.matchAll(new RegExp(`create policy \\w+ on public\\.${table}\\s+for (insert|update|delete)[^;]*;`, "g"))];
      expect(writes.length, table).toBe(3);
      for (const w of writes) expect(w[0]).toContain("public.is_app_organizer()");
    }
  });

  it("defines an organizer as a confirmed, non-anonymous, listed user signed in with an emailed code", () => {
    // The LAST definitions win: setup.sql runs every migration in order. Since schema 16 the rules
    // live in app_organizer_role() (admin or staff) and is_app_organizer() means an admin.
    const last = [...sql.matchAll(/create or replace function public\.is_app_organizer\(\)[\s\S]*?\$\$;/g)].at(-1)?.[0] ?? "";
    expect(last).toContain("public.app_organizer_role() = 'admin'");
    const fn = [...sql.matchAll(/create or replace function public\.app_organizer_role\(\)[\s\S]*?\$\$;/g)].at(-1)?.[0] ?? "";
    expect(fn).toContain("security definer");
    expect(fn).toContain("set search_path = public, pg_temp");
    expect(fn).toContain("'is_anonymous'");
    expect(fn).toContain("email_confirmed_at is not null");
    expect(fn).toContain("coalesce(u.is_anonymous, false) = false");
    expect(fn).toContain("public.app_organizers");
    // Schema 8: the current session must come from an email code (GoTrue amr "otp"), never a password.
    expect(fn).toContain(`coalesce(auth.jwt() -> 'amr', '[]'::jsonb) @> '[{"method": "otp"}]'::jsonb`);
  });

  it("pins search_path on every function and keeps SECURITY DEFINER ones off anon", () => {
    const fns = [...sql.matchAll(/create or replace function public\.(\w+)\([\s\S]*?\$\$;/g)];
    expect(fns.length).toBeGreaterThan(0);
    for (const fn of fns) {
      expect(fn[0], fn[1]).toMatch(/set search_path = /);
      if (fn[0].includes("security definer")) {
        expect(sql, fn[1]).toMatch(new RegExp(`revoke all on function public\\.${fn[1] ?? ""}\\([^)]*\\) from public, anon`));
      }
    }
  });

  describe("schema 6 (push and profile hardening)", () => {
    const v6 = readFileSync(join(dir, "migrations", "0006_push_hardening.sql"), "utf8");

    it("keeps the push-service allowlist identical in the database, the app server and the attendee client", () => {
      const inSql = /endpoint ~ '([^']+)'/.exec(v6)?.[1];
      const template = readFileSync(join(process.cwd(), "server/worker/templates/server/push.mjs"), "utf8");
      const inServer = /const PUSH_ENDPOINT_RE = \/(.+)\/;/.exec(template)?.[1];
      const unescapeSlashes = (source: string | undefined) => (source ?? "").replace(/\\\//g, "/");
      expect(inSql).toBeTruthy();
      expect(unescapeSlashes(inServer)).toBe(inSql);
      expect(unescapeSlashes(PUSH_ENDPOINT_RE.source)).toBe(inSql);
    });

    it("makes profiles private by default and takes profile_public away from organizers", () => {
      expect(v6).toContain("alter table public.attendees alter column profile_public set default false;");
      expect(v6).toContain("revoke insert (profile_public), update (profile_public) on public.attendees from authenticated;");
    });

    it("backfills existing profiles to private only while upgrading from a schema before 6", () => {
      const backfill = v6.indexOf("update public.attendees set profile_public = false");
      const guard = v6.indexOf("if not exists (select 1 from public.app_schema_version where version >= 6) then");
      const record = v6.indexOf("insert into public.app_schema_version (version) values (6)");
      expect(guard).toBeGreaterThan(-1);
      expect(guard).toBeLessThan(backfill);
      expect(backfill).toBeLessThan(record);
    });

    it("adds its checks NOT VALID, so rows stored before schema 6 never abort the upgrade", () => {
      for (const name of ["push_subscriptions_endpoint_push_service", "announcements_url_check"]) {
        expect(v6).toMatch(new RegExp(`drop constraint if exists ${name};\\s*alter table public\\.\\w+ add constraint ${name} check \\([\\s\\S]*?\\) not valid;`));
      }
    });
  });

  describe("schema 8 (organizers sign in with a code)", () => {
    const v8 = readFileSync(join(dir, "migrations", "0008_organizer_code_sign_in.sql"), "utf8").toLowerCase();

    it("keeps is_app_organizer a pinned SECURITY DEFINER function, closed to anon", () => {
      const fn = /create or replace function public\.is_app_organizer\(\)[\s\S]*?\$\$;/.exec(v8)?.[0] ?? "";
      expect(fn).toContain("security definer");
      expect(fn).toContain("set search_path = public, pg_temp");
      expect(v8).toContain("revoke all on function public.is_app_organizer() from public, anon, authenticated;");
      expect(v8).toContain("grant execute on function public.is_app_organizer() to authenticated, service_role;");
    });

    it("is the last migration to define is_app_organizer", () => {
      const definers = migrations.filter((f) => readFileSync(join(dir, "migrations", f), "utf8").toLowerCase().includes("create or replace function public.is_app_organizer()"));
      expect(definers.at(-1)).toBe("0016_profiles_points_staff.sql");
    });
  });

  describe("setup.sql is ONE transaction", () => {
    const setup = readFileSync(join(dir, "setup.sql"), "utf8");
    const control = setup.split("\n").filter((line) => /^(begin|commit|rollback|end|start transaction);$/i.test(line.trim()));

    it("wraps every migration in a single begin/commit, before the first-organizer line", () => {
      // plpgsql bodies end with an indented-or-not `end;` too: only the top-level begin/commit count.
      expect(control.filter((line) => /^(begin|commit);$/i.test(line.trim()))).toEqual(["begin;", "commit;"]);
      const begin = setup.indexOf("\nbegin;\n");
      const commit = setup.indexOf("\ncommit;\n");
      expect(begin).toBeLessThan(setup.indexOf("-- ════ 0001_init.sql ════"));
      expect(commit).toBeGreaterThan(setup.indexOf("-- ════ " + (migrations.at(-1) ?? "") + " ════"));
      expect(commit).toBeLessThan(setup.indexOf("-- ════ First organizer ════"));
    });

    it("refuses a migration without exactly one begin/commit, or with a statement a transaction cannot run", () => {
      expect(migrationBody("ok.sql", "-- c\nbegin;\nselect 1;\ncommit;\n")).toBe("-- c\nselect 1;");
      expect(() => migrationBody("none.sql", "select 1;\n")).toThrow(/exactly one/);
      expect(() => migrationBody("two.sql", "begin;\ncommit;\nbegin;\ncommit;\n")).toThrow(/exactly one/);
      expect(() => migrationBody("idx.sql", "begin;\ncreate index concurrently i on t (c);\ncommit;\n")).toThrow(/transaction/);
      expect(() => migrationBody("enum.sql", "begin;\nalter type public.k add value 'x';\ncommit;\n")).toThrow(/transaction/);
      // A comment may mention it.
      expect(() => migrationBody("comment.sql", "-- never CREATE INDEX CONCURRENTLY here\nbegin;\ncommit;\n")).not.toThrow();
    });
  });

  describe("schema 9 (push delivery)", () => {
    const v9 = readFileSync(join(dir, "migrations", "0009_push_delivery.sql"), "utf8").toLowerCase();

    it("records the push key each subscription was made with, as an optional 87-character base64url key", () => {
      expect(v9).toContain("alter table public.push_subscriptions add column if not exists push_public_key text;");
      expect(v9).toContain("push_public_key is null or push_public_key ~ '^[a-za-z0-9_-]{87}$'");
      const fn = [...sql.matchAll(/create or replace function public\.register_push_subscription\([\s\S]*?\$\$;/g)].at(-1)?.[0] ?? "";
      expect(fn).toContain("p_push_public_key text default null");
      expect(fn).toContain("push_public_key = excluded.push_public_key");
      expect(fn).toContain("security definer");
      // Two overloads accepting the same named arguments would make PostgREST refuse the call.
      expect(v9).toContain("drop function if exists public.register_push_subscription(text, text, text, text);");
      expect(v9).toContain("revoke all on function public.register_push_subscription(text, text, text, text, text) from public, anon, authenticated;");
      expect(v9).toContain("grant execute on function public.register_push_subscription(text, text, text, text, text) to authenticated;");
    });

    it("claims reminders in bounded chunks (≤ 1000, PostgREST's row cap), skipping rows already recorded", () => {
      const fn = /create or replace function public\.claim_session_reminders[\s\S]*?\$\$;/.exec(v9)?.[0] ?? "";
      expect(fn).toContain("p_limit integer default 500");
      expect(fn).toContain("limit greatest(1, least(coalesce(p_limit, 500), 1000))");
      expect(fn).toContain("not exists");
      expect(fn).toContain("on conflict on constraint reminders_sent_pkey do nothing");
      expect(fn).not.toContain("security definer");
      expect(v9).toContain("drop function if exists public.claim_session_reminders(text[]);");
      expect(v9).toContain("revoke all on function public.claim_session_reminders(text[], integer) from public, anon, authenticated;");
      expect(v9).toContain("grant execute on function public.claim_session_reminders(text[], integer) to service_role;");
    });

    it("lets only the app server give reminders back", () => {
      const fn = /create or replace function public\.release_session_reminders[\s\S]*?\$\$;/.exec(v9)?.[0] ?? "";
      expect(fn).toContain("delete from public.reminders_sent");
      expect(fn).not.toContain("security definer");
      expect(v9).toContain("revoke all on function public.release_session_reminders(uuid[], text[]) from public, anon, authenticated;");
      expect(v9).toContain("grant execute on function public.release_session_reminders(uuid[], text[]) to service_role;");
    });

    it("keeps the server's subscription selects and the client's key check in step with the column", () => {
      const push = readFileSync(join(process.cwd(), "server/worker/templates/server/push.mjs"), "utf8");
      const reminders = readFileSync(join(process.cwd(), "server/worker/templates/server/reminders.mjs"), "utf8");
      expect(push).toContain("select=id,endpoint,p256dh,auth,failed_count,push_public_key&");
      expect(reminders).toContain("select=id,user_id,endpoint,p256dh,auth,failed_count,push_public_key&");
      const client = readFileSync(join(process.cwd(), "src/lib/public/attendee-api.ts"), "utf8");
      expect(client).toContain("const PUSH_PUBLIC_KEY_RE = /^[A-Za-z0-9_-]{87}$/;");
    });
  });

  describe("schema 10 (announcement types)", () => {
    const v10 = readFileSync(join(dir, "migrations", "0010_announcement_kinds.sql"), "utf8").toLowerCase();

    it("adds kind with an info default (existing rows become info) and a CHECK on the three types", () => {
      expect(v10).toContain("alter table public.announcements add column if not exists kind text not null default 'info';");
      expect(v10).toContain("drop constraint if exists announcements_kind_check;");
      expect(v10).toContain("check (kind in ('info', 'schedule', 'urgent'))");
    });

    it("lets organizers write kind but never created_by or sent_at, and re-states every role's grants", () => {
      expect(v10).toContain("grant insert (title, body, url, publish_at, kind) on public.announcements to authenticated;");
      expect(v10).toContain("grant update (title, body, url, publish_at, kind) on public.announcements to authenticated;");
      expect(v10).toContain("grant select on public.announcements to anon, authenticated;");
      expect(v10).toContain("grant select, insert, update, delete on public.announcements to service_role;");
      expect(v10).not.toMatch(/grant (insert|update) \([^)]*(sent_at|created_by)/);
    });

    it("comes after schema 1 in setup.sql, so a re-run re-grants kind after 0001 re-states the old column grants", () => {
      const v1 = sql.indexOf("grant insert (title, body, url, publish_at) on public.announcements to authenticated;");
      const v10Grant = sql.indexOf("grant insert (title, body, url, publish_at, kind) on public.announcements to authenticated;");
      expect(v1).toBeGreaterThan(-1);
      expect(v10Grant).toBeGreaterThan(v1);
    });
  });

  describe("schema 11 (attendee accounts)", () => {
    const v11 = readFileSync(join(dir, "migrations", "0011_attendee_accounts.sql"), "utf8").toLowerCase();
    const register = /create or replace function public\.register_push_subscription\([\s\S]*?\$\$;/.exec(v11)?.[0] ?? "";

    it("keeps register_push_subscription a pinned SECURITY DEFINER function, closed to anon", () => {
      expect(register).toContain("security definer");
      expect(register).toContain("set search_path = public, pg_temp");
      expect(register).toContain("if auth.uid() is null then");
      expect(v11).toContain("revoke all on function public.register_push_subscription(text, text, text, text, text) from public, anon, authenticated;");
      expect(v11).toContain("grant execute on function public.register_push_subscription(text, text, text, text, text) to authenticated;");
    });

    it("makes room for a new device by evicting the caller's least recently seen ones, at the row cap of schema 1", () => {
      const cap = /cap constant int := (\d+);/.exec(register)?.[1];
      const triggerCap = /when 'push_subscriptions' then (\d+)/.exec(sql)?.[1];
      expect(cap).toBeDefined();
      expect(cap).toBe(triggerCap);
      // Only for a device new to this user, only the caller's own rows, keeping cap - 1.
      expect(register).toContain("if not exists (select 1 from public.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid()) then");
      expect(register).toMatch(/delete from public\.push_subscriptions\s+where id in \(\s+select id from public\.push_subscriptions\s+where user_id = auth\.uid\(\)\s+order by last_seen_at desc, created_at desc\s+offset cap - 1\s+\);/);
    });

    it("is kept by schema 12, the last definition, with the eviction and the trusted-session check", () => {
      const last = [...sql.matchAll(/create or replace function public\.register_push_subscription\([\s\S]*?\$\$;/g)].at(-1)?.[0] ?? "";
      expect(last).toContain("offset cap - 1");
      expect(last).toContain("if not public.is_trusted_attendee_session() then");
    });
  });

  describe("schema 12 (attendee rows refuse password sessions)", () => {
    const v12 = readFileSync(join(dir, "migrations", "0012_attendee_code_sessions.sql"), "utf8").toLowerCase();

    it("trusts only anonymous and emailed-code sessions, in a pinned invoker function closed to anon", () => {
      const fn = /create or replace function public\.is_trusted_attendee_session\(\)[\s\S]*?\$\$;/.exec(v12)?.[0] ?? "";
      expect(fn).toContain("(auth.jwt() ->> 'is_anonymous')::boolean");
      expect(fn).toContain(`coalesce(auth.jwt() -> 'amr', '[]'::jsonb) @> '[{"method": "otp"}]'::jsonb`);
      expect(fn).not.toContain("security definer");
      expect(fn).toContain("set search_path = public, pg_temp");
      expect(v12).toContain("revoke all on function public.is_trusted_attendee_session() from public, anon, authenticated;");
      expect(v12).toContain("grant execute on function public.is_trusted_attendee_session() to authenticated, service_role;");
    });

    it("requires it on every attendee-owned policy and in register_push_subscription, as the last definitions", () => {
      for (const policy of ["push_subscriptions_own_select", "push_subscriptions_own_insert", "push_subscriptions_own_update", "push_subscriptions_own_delete", "bookmarks_own_select", "bookmarks_own_insert", "bookmarks_own_delete"]) {
        const definitions = [...sql.matchAll(new RegExp(`create policy ${policy} [\\s\\S]*?;`, "g"))].map((m) => m[0]);
        expect(definitions.at(-1), policy).toContain("(select public.is_trusted_attendee_session())");
      }
      const register = [...sql.matchAll(/create or replace function public\.register_push_subscription\([\s\S]*?\$\$;/g)].at(-1)?.[0] ?? "";
      expect(register).toContain("if not public.is_trusted_attendee_session() then");
      expect(register).toContain("security definer");
    });

    it("bounds the push keys NOT VALID, in step with the attendee client", () => {
      expect(v12).toMatch(/drop constraint if exists push_subscriptions_key_lengths;\s*alter table public\.push_subscriptions add constraint push_subscriptions_key_lengths check \([\s\S]*?\) not valid;/);
      expect(v12).toContain(`char_length(p256dh) <= ${String(PUSH_P256DH_MAX)} and char_length(auth) <= ${String(PUSH_AUTH_MAX)}`);
    });

    it("re-states every role's grants on the attendee tables", () => {
      expect(v12).toContain("grant select, insert, update, delete on public.push_subscriptions to authenticated;");
      expect(v12).toContain("grant select, insert, delete on public.bookmarks to authenticated;");
      expect(v12).toContain("grant select, insert, update, delete on public.push_subscriptions, public.bookmarks to service_role;");
    });
  });

  describe("schema 13 (one-transaction score publish)", () => {
    const v13 = readFileSync(join(dir, "migrations", "0013_publish_live_scores.sql"), "utf8").toLowerCase();
    const fn = /create or replace function public\.publish_live_scores\(points jsonb\)[\s\S]*?\$\$;/.exec(v13)?.[0] ?? "";

    it("is a pinned SECURITY INVOKER function (the organizer policies authorize the writes) that checks the organizer first", () => {
      expect(fn).toContain("returns timestamptz");
      expect(fn).toContain("security invoker");
      expect(fn).not.toContain("security definer");
      expect(fn).toContain("set search_path = public, pg_temp");
      const organizer = fn.indexOf("if not public.is_app_organizer() then");
      expect(organizer).toBeGreaterThan(-1);
      expect(organizer).toBeLessThan(fn.indexOf("insert into public.live_scores "));
    });

    it("checks shape and bounds before its first write", () => {
      const firstWrite = fn.indexOf("insert into public.live_scores ");
      for (const check of ["jsonb_typeof(scores) <> 'object'", "from jsonb_object_keys(scores)) > max_teams", "not between 1 and max_team_id", "> max_points"]) {
        expect(fn.indexOf(check), check).toBeGreaterThan(-1);
        expect(fn.indexOf(check), check).toBeLessThan(firstWrite);
      }
    });

    it("upserts, drops the teams that left, then stamps the meta row with the project's clock, and returns it", () => {
      const upsert = fn.indexOf("on conflict (team_id) do update set points = excluded.points");
      const drop = fn.indexOf("delete from public.live_scores s where not (scores ? s.team_id);");
      const meta = fn.indexOf("insert into public.live_scores_meta as m (id, updated_at) values (1, now())");
      expect(upsert).toBeGreaterThan(-1);
      expect(drop).toBeGreaterThan(upsert);
      expect(meta).toBeGreaterThan(drop);
      expect(fn).toContain("returning m.updated_at into published;");
      // One function call = one transaction: no transaction control inside.
      expect(fn).not.toMatch(/\b(commit|rollback)\b/);
    });

    it("is for signed-in callers only", () => {
      expect(v13).toContain("revoke all on function public.publish_live_scores(jsonb) from public, anon, authenticated;");
      expect(v13).toContain("grant execute on function public.publish_live_scores(jsonb) to authenticated;");
      expect(grantsTo("live_scores", "anon")).toEqual(["select"]);
    });
  });

  describe("schema 7 (bookmark reminders)", () => {
    const v7 = readFileSync(join(dir, "migrations", "0007_session_reminders.sql"), "utf8").toLowerCase();

    it("lets only the app server claim reminders", () => {
      expect(v7).toContain("revoke all on function public.claim_session_reminders(text[]) from public, anon, authenticated;");
      expect(v7).toContain("grant execute on function public.claim_session_reminders(text[]) to service_role;");
      const fn = /create or replace function public\.claim_session_reminders[\s\S]*?\$\$;/.exec(v7)?.[0] ?? "";
      expect(fn).not.toContain("security definer");
      // Claims (and returns) only rows not recorded before: the at-most-once guarantee.
      expect(fn).toContain("on conflict on constraint reminders_sent_pkey do nothing");
      expect(fn).toContain("returning");
      expect(fn).toContain("p_session_ids[1:200]");
    });

    it("re-states every grant explicitly, including service_role", () => {
      expect(v7).toContain("grant select, insert, delete on public.bookmarks to authenticated;");
      expect(v7).toContain("grant select, insert, update, delete on public.bookmarks, public.reminders_sent to service_role;");
    });

    it("adds the bookmark key check NOT VALID, so rows stored before schema 7 never abort the upgrade", () => {
      expect(v7).toMatch(/drop constraint if exists bookmarks_session_key;\s*alter table public\.bookmarks add constraint bookmarks_session_key check \([\s\S]*?\) not valid;/);
    });
  });

  describe("every schema bump has its upgrade test wired", () => {
    // Each block in scripts/test-db-security.sh applies migrations 0001..K by hand-written
    // globs, then a fixture, today's setup.sql and the assertions. A new schema N must add
    // the upgrade-from-(N-1) block, or a live schema-(N-1) project's upgrade is never tested.
    const script = readFileSync(join(process.cwd(), "scripts/test-db-security.sh"), "utf8");
    const lines = script.split("\n");
    const numberOf = (file: string) => Number(/^(\d{4})_/.exec(file)?.[1]);
    const latest = Math.max(...migrations.map(numberOf));
    const globToRegExp = (glob: string) =>
      new RegExp(`^${glob.replace(/[.+^${}()|\\]/g, "\\$&").replace(/\*/g, ".*")}$`);

    it("knows the migrations (schema 6 is where upgrade tests start)", () => {
      expect(latest).toBeGreaterThanOrEqual(6);
    });

    for (let from = 5; from < Math.max(latest, 6); from += 1) {
      it(`upgrade-from-${String(from)}: fixture + assertions exist, run, and start from exactly migrations 0001-${String(from).padStart(4, "0")}`, () => {
        for (const file of [`upgrade-from-${String(from)}-fixture.sql`, `upgrade-from-${String(from)}.sql`]) {
          expect(readdirSync(join(dir, "tests")), `supabase-app/tests/${file}`).toContain(file);
          expect(script, `test-db-security.sh runs ${file}`).toContain(`supabase-app/tests/${file}"`);
        }
        const fixtureLine = lines.findIndex((l) => l.includes(`tests/upgrade-from-${String(from)}-fixture.sql`));
        const loop = lines.slice(0, fixtureLine).reverse().find((l) => l.startsWith("for db_test_app_migration in "));
        expect(loop, "the block applies the old migrations in a for loop").toBeTruthy();
        const globs = [...(loop ?? "").matchAll(/supabase-app\/migrations\/([^"\s;]+)/g)].map((m) => globToRegExp(m[1] ?? ""));
        const applied = migrations.filter((f) => globs.some((g) => g.test(f)));
        expect(applied).toEqual(migrations.filter((f) => numberOf(f) <= from));
      });
    }
  });
});
